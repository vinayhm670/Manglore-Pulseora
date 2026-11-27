import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  Square,
  RotateCcw,
  SlidersHorizontal,
  X,
  AlertCircle,
  Check,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  detectMessageLanguage,
  LANGUAGE_CAPABILITIES,
  normalizeMultilingualText,
} from '../lib/language.ts';
import type {
  CompanionMessage,
  LanguagePreference,
  SupportedLanguageCode,
  VoiceAssistantState,
} from '../types/pulseora.ts';

interface PulseoraCompanionProps {
  onCloseDrawer?: () => void;
  variant?: 'sidebar' | 'drawer' | 'mobile-page';
}

const QUICK_PROMPTS: { label: string; lang: SupportedLanguageCode; text: string }[] = [
  { label: 'EN · Sleep & HR', lang: 'en', text: 'Why is my resting heart rate slightly higher after short sleep?' },
  { label: 'हिन्दी · बुखार/थकान', lang: 'hi', text: 'मुझे आज हल्का बुखार और थकान महसूस हो रही है, मुझे क्या करना चाहिए?' },
  { label: 'ಕನ್ನಡ · ಆರೋಗ್ಯ ಸಲಹೆ', lang: 'kn', text: 'ನನಗೆ ಸ್ವಲ್ಪ ತಲೆನೋವು ಮತ್ತು ಸುಸ್ತು ಇದೆ, ದಯವಿಟ್ಟು ಸಲಹೆ ನೀಡಿ.' },
  { label: 'ತುಳು · Text Only', lang: 'tcy', text: 'ಎಂಚ ಉಲ್ಲರ್? ಎಂಕ್ ಮಸ್ತ್ ಸುಸ್ತು ಆವೊಂದುಂಡು.' },
];

export const PulseoraCompanion: React.FC<PulseoraCompanionProps> = ({
  onCloseDrawer,
  variant = 'sidebar',
}) => {
  const { user, apiFetch } = useAuth();
  const [preferredLanguage, setPreferredLanguage] = useState<LanguagePreference>('auto');
  const [messages, setMessages] = useState<CompanionMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: `Namaste${user ? ` ${user.name}` : ''}. I am your PULSEORA Companion. Type or speak naturally in English, ಕನ್ನಡ, हिन्दी, or ತುಳು — I will detect your language and reply in the same language.`,
      timestamp: new Date().toISOString(),
      language: 'en',
      ttsSupported: true,
    },
  ]);

  const [inputText, setInputText] = useState('');
  const [voiceState, setVoiceState] = useState<VoiceAssistantState>('Idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [editableTranscript, setEditableTranscript] = useState<string | null>(null);
  const [transcriptLang, setTranscriptLang] = useState<SupportedLanguageCode>('en');
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);

  // Real voice modulation settings
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [playbackVolume, setPlaybackVolume] = useState<number>(0.9);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);
  const [activeSpeakingId, setActiveSpeakingId] = useState<string | null>(null);

  // Real live microphone waveform levels (only populated when MediaRecorder + AnalyserNode are active)
  const [audioLevels, setAudioLevels] = useState<number[]>(Array(16).fill(4));

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef<boolean>(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, voiceState]);

  const activeCapability = useMemo(() => {
    if (preferredLanguage !== 'auto') {
      return LANGUAGE_CAPABILITIES[preferredLanguage];
    }
    if (inputText.trim()) {
      return detectMessageLanguage(inputText, 'auto', messages[messages.length - 1]?.language).capabilities;
    }
    const lastLang = messages[messages.length - 1]?.language ?? 'en';
    return LANGUAGE_CAPABILITIES[lastLang];
  }, [inputText, messages, preferredLanguage]);

  const stopPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setActiveSpeakingId(null);
    setVoiceState((prev) => (prev === 'Speaking' ? 'Completed' : prev));
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setAudioLevels(Array(16).fill(4));
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      stopAudioMeter();
    };
  }, [stopAudioMeter, stopPlayback]);

  const speakWithVerifiedBrowserVoice = useCallback(
    (text: string, lang: SupportedLanguageCode, messageId: string): boolean => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
      const cap = LANGUAGE_CAPABILITIES[lang];
      if (cap.ttsSupport === 'unavailable') return false;

      const voices = window.speechSynthesis.getVoices();
      const targetPrefix = lang === 'hi' ? 'hi' : lang === 'kn' ? 'kn' : 'en';
      // Strictly match the target language voice — NEVER fall back to another language!
      const exactVoice =
        voices.find((v) => v.lang.toLowerCase() === cap.locale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));

      if (!exactVoice) {
        return false;
      }

      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.voice = exactVoice;
      utter.lang = exactVoice.lang;
      utter.rate = playbackSpeed;
      utter.volume = playbackVolume;
      utter.onstart = () => {
        setVoiceState('Speaking');
        setActiveSpeakingId(messageId);
      };
      utter.onend = () => {
        setActiveSpeakingId(null);
        setVoiceState('Completed');
      };
      utter.onerror = () => {
        setActiveSpeakingId(null);
        setVoiceState('Completed');
      };
      window.speechSynthesis.speak(utter);
      return true;
    },
    [playbackSpeed, playbackVolume]
  );

  const speakMessage = useCallback(
    async (msg: CompanionMessage) => {
      const cap = LANGUAGE_CAPABILITIES[msg.language];
      if (cap.ttsSupport === 'unavailable') {
        setVoiceError(cap.notes);
        return;
      }

      stopPlayback();
      setVoiceError(null);
      setVoiceState('Speaking');
      setActiveSpeakingId(msg.id);

      try {
        const res = await apiFetch<{
          supported: boolean;
          audioBase64?: string;
          mimeType?: string;
          message?: string;
        }>('/api/companion/tts', {
          method: 'POST',
          body: JSON.stringify({
            text: msg.text,
            language: msg.language,
            voiceName: selectedVoice,
          }),
        });

        if (!res.supported || !res.audioBase64) {
          throw new Error(res.message || 'Server TTS unavailable for this language.');
        }

        const audio = new Audio(`data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`);
        audio.playbackRate = playbackSpeed;
        audio.volume = playbackVolume;
        audioRef.current = audio;
        audio.onended = () => {
          setActiveSpeakingId(null);
          setVoiceState('Completed');
        };
        audio.onerror = () => {
          setActiveSpeakingId(null);
          setVoiceState('Completed');
          setVoiceError('Audio playback failed on this browser.');
        };
        await audio.play();
      } catch (err) {
        // Fallback ONLY if the browser has a verified exact-locale voice (e.g. hi-IN for Hindi, kn-IN for Kannada)
        const usedBrowser = speakWithVerifiedBrowserVoice(msg.text, msg.language, msg.id);
        if (!usedBrowser) {
          setActiveSpeakingId(null);
          setVoiceState('Completed');
          const reason = err instanceof Error ? err.message : 'TTS unavailable';
          setVoiceError(
            `${cap.name} speech playback requires Gemini TTS or a local ${cap.locale} device voice (${reason}). Showing text response.`
          );
        }
      }
    },
    [apiFetch, playbackSpeed, playbackVolume, selectedVoice, speakWithVerifiedBrowserVoice, stopPlayback]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const clean = normalizeMultilingualText(rawText);
      if (!clean) return;

      setVoiceError(null);
      setEditableTranscript(null);
      const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
      const localDetect = detectMessageLanguage(clean, preferredLanguage, lastAssistant?.language);

      const userMsg: CompanionMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: clean,
        timestamp: new Date().toISOString(),
        language: localDetect.language,
        detectedMethod: localDetect.method,
        isMixedLanguage: localDetect.isMixedLanguage,
      };

      setMessages((prev) => [...prev, userMsg]);
      setInputText('');
      setVoiceState('Thinking');

      try {
        const res = await apiFetch<{
          reply: string;
          detectedLanguage: SupportedLanguageCode;
          detection: ReturnType<typeof detectMessageLanguage>;
          capabilities: (typeof LANGUAGE_CAPABILITIES)['en'];
          disclaimer: string;
        }>('/api/companion/chat', {
          method: 'POST',
          body: JSON.stringify({
            message: clean,
            preferredLanguage,
            conversationHistory: messages.slice(-8).map((m) => ({
              role: m.role,
              text: m.text,
              language: m.language,
            })),
          }),
        });

        const ttsOk = res.capabilities.ttsSupport !== 'unavailable';
        const assistantMsg: CompanionMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          timestamp: new Date().toISOString(),
          language: res.detectedLanguage,
          detectedMethod: res.detection.method,
          isMixedLanguage: res.detection.isMixedLanguage,
          ttsSupported: ttsOk,
          ttsNotice: ttsOk ? undefined : res.capabilities.notes,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        if (autoSpeak && ttsOk) {
          await speakMessage(assistantMsg);
        } else {
          setVoiceState('Completed');
        }
      } catch (err) {
        setVoiceState('Idle');
        setVoiceError(err instanceof Error ? err.message : 'Could not reach PULSEORA AI companion.');
      }
    },
    [apiFetch, autoSpeak, messages, preferredLanguage, speakMessage]
  );

  const stopRecording = useCallback((cancel = false) => {
    cancelledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopAudioMeter();
      if (cancel) setVoiceState('Idle');
    }
  }, [stopAudioMeter]);

  const startRecording = useCallback(async () => {
    setVoiceError(null);
    setEditableTranscript(null);

    if (preferredLanguage === 'tcy') {
      setVoiceError(LANGUAGE_CAPABILITIES.tcy.notes);
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('Microphone capture is not supported in this browser. Please type your message below.');
      return;
    }

    try {
      stopPlayback();
      cancelledRef.current = false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      // Real live audio analyser waveform + silence detection
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      source.connect(analyser);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      let heardSpeech = false;
      let silenceStartedAt = 0;

      const tick = () => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
        analyser.getByteFrequencyData(freqData);
        const bars = Array.from({ length: 16 }, (_, i) => {
          const val = freqData[i % freqData.length] || 0;
          return Math.max(4, Math.round((val / 255) * 26));
        });
        setAudioLevels(bars);

        const avg = freqData.reduce((a, b) => a + b, 0) / freqData.length;
        if (avg > 18) {
          heardSpeech = true;
          silenceStartedAt = 0;
        } else if (heardSpeech) {
          if (!silenceStartedAt) silenceStartedAt = Date.now();
          else if (Date.now() - silenceStartedAt > 2400) {
            stopRecording(false);
            return;
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopAudioMeter();
        if (cancelledRef.current) {
          setVoiceState('Idle');
          return;
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setVoiceState('Idle');
          setVoiceError('No audio captured. Hold or speak clearly into your microphone, or type below.');
          return;
        }

        setVoiceState('Transcribing');
        try {
          const arrayBuf = await blob.arrayBuffer();
          const bytes = new Uint8Array(arrayBuf);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const audioBase64 = btoa(bin);

          const res = await apiFetch<{
            supported: boolean;
            transcript: string;
            detectedLanguage: SupportedLanguageCode;
            error?: string;
          }>('/api/companion/transcribe', {
            method: 'POST',
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              preferredLanguage,
            }),
          });

          if (!res.supported) {
            setVoiceState('Idle');
            setVoiceError(res.error || 'Speech recognition unavailable for this language.');
            return;
          }

          if (!res.transcript) {
            setVoiceState('Idle');
            setVoiceError('Could not hear speech clearly. Try again or type your message.');
            return;
          }

          setEditableTranscript(res.transcript);
          setTranscriptLang(res.detectedLanguage);
          setVoiceState('Completed');
        } catch (err) {
          setVoiceState('Idle');
          setVoiceError(err instanceof Error ? err.message : 'Transcription failed. Please use text input.');
        }
      };

      recorder.start(250);
      setVoiceState('Listening');
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      stopAudioMeter();
      setVoiceState('Idle');
      setVoiceError('Microphone permission denied or unavailable. Text input remains ready.');
    }
  }, [apiFetch, preferredLanguage, stopAudioMeter, stopPlayback, stopRecording]);

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(inputText);
  };

  const containerHeightClass =
    variant === 'mobile-page'
      ? 'h-[calc(100dvh-7.5rem)]'
      : variant === 'drawer'
        ? 'h-full'
        : 'h-full max-h-[calc(100vh-4rem)]';

  return (
    <aside
      aria-label="PULSEORA Multilingual Companion"
      className={`w-full min-w-0 max-w-full ${containerHeightClass} flex flex-col bg-white overflow-hidden`}
    >
      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-[#E6DDD0] bg-[#FAF7F2]/80 flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#721B2E] shrink-0" />
            <h2 className="text-sm font-semibold text-[#1F1A1C] truncate">PULSEORA Companion</h2>
          </div>
          <p className="text-[11px] text-[#6B5E62] truncate">
            {activeCapability.nativeName} · {activeCapability.ttsSupport === 'supported' ? `Voice (${activeCapability.locale})` : 'Text only'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label htmlFor="companion-lang-select" className="sr-only">
            Language preference
          </label>
          <select
            id="companion-lang-select"
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value as LanguagePreference)}
            className="text-xs px-2 py-1.5 rounded-lg border border-[#D8CEC0] bg-white text-[#1F1A1C] focus:outline-none focus:border-[#721B2E] max-w-[110px]"
          >
            <option value="auto">Auto-Detect</option>
            <option value="en">English</option>
            <option value="kn">ಕನ್ನಡ</option>
            <option value="hi">हिन्दी</option>
            <option value="tcy">ತುಳು (Text)</option>
          </select>

          <button
            type="button"
            onClick={() => setShowVoiceSettings((s) => !s)}
            aria-label="Toggle voice modulation settings"
            aria-expanded={showVoiceSettings}
            className={`p-2 rounded-lg border transition-colors ${
              showVoiceSettings
                ? 'bg-[#721B2E] text-white border-[#721B2E]'
                : 'bg-white text-[#574B4F] border-[#D8CEC0] hover:text-[#1F1A1C]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close companion panel"
              className="p-2 rounded-lg border border-[#D8CEC0] bg-white text-[#574B4F] hover:text-[#1F1A1C]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Voice Settings Drawer */}
      {showVoiceSettings && (
        <div className="shrink-0 px-4 py-3 bg-[#F5EFE6] border-b border-[#E6DDD0] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#1F1A1C]">Voice & Audio Controls</span>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => setAutoSpeak(e.target.checked)}
                className="accent-[#721B2E]"
              />
              <span className="text-[#574B4F]">Auto-play reply</span>
            </label>
          </div>

          {activeCapability.ttsSupport === 'unavailable' ? (
            <p className="text-[11px] text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] rounded-lg p-2">
              {activeCapability.notes} Voice modulation controls are disabled for Tulu.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="voice-persona" className="block text-[11px] text-[#6B5E62] mb-1">
                  Voice ({activeCapability.locale})
                </label>
                <select
                  id="voice-persona"
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="w-full px-2 py-1 rounded border border-[#D8CEC0] bg-white text-xs"
                >
                  {activeCapability.verifiedVoiceIds.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="voice-speed" className="block text-[11px] text-[#6B5E62] mb-1">
                  Speed: <span className="font-mono">{playbackSpeed.toFixed(2)}x</span>
                </label>
                <input
                  id="voice-speed"
                  type="range"
                  min={0.85}
                  max={1.25}
                  step={0.05}
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                  className="w-full accent-[#721B2E]"
                />
              </div>
              <div>
                <label htmlFor="voice-volume" className="block text-[11px] text-[#6B5E62] mb-1">
                  Volume: <span className="font-mono">{Math.round(playbackVolume * 100)}%</span>
                </label>
                <input
                  id="voice-volume"
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.1}
                  value={playbackVolume}
                  onChange={(e) => setPlaybackVolume(Number(e.target.value))}
                  className="w-full accent-[#721B2E]"
                />
              </div>
              <div>
                <label htmlFor="voice-pitch-disabled" className="block text-[11px] text-[#6B5E62] mb-1">
                  Pitch (Provider fixed)
                </label>
                <input
                  id="voice-pitch-disabled"
                  type="range"
                  disabled
                  value={1}
                  title="Gemini neural WAV synthesis uses natural prosody without client pitch shift."
                  className="w-full opacity-40 cursor-not-allowed"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Multilingual Test Chips */}
      <div className="shrink-0 px-3 py-2 border-b border-[#EFE7DA] bg-[#FAF7F2]/40 flex flex-wrap items-center gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => void sendMessage(q.text)}
            className="whitespace-nowrap px-2 py-1 rounded-md border border-[#E6DDD0] bg-white hover:border-[#721B2E] text-[11px] font-medium text-[#574B4F] hover:text-[#721B2E] transition-colors"
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Scrollable Conversation Area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3.5 pulseora-scroll">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const cap = LANGUAGE_CAPABILITIES[msg.language];
          const isSpeakingThis = activeSpeakingId === msg.id;

          return (
            <div
              key={msg.id}
              className={`flex flex-col min-w-0 ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed break-words [overflow-wrap:anywhere] ${
                  isUser
                    ? 'bg-[#721B2E] text-[#FAF7F2] rounded-br-sm'
                    : 'bg-[#F5EFE6] text-[#1F1A1C] border border-[#E6DDD0] rounded-bl-sm'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.text}</p>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6B5E62] px-1">
                <span>{cap.nativeName}</span>
                {msg.isMixedLanguage && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Mixed-script</span>
                  </>
                )}
                {!isUser && (
                  <>
                    <span aria-hidden="true">·</span>
                    {cap.ttsSupport === 'unavailable' ? (
                      <span className="text-[#92400E]">Voice unavailable (text only)</span>
                    ) : isSpeakingThis ? (
                      <button
                        type="button"
                        onClick={stopPlayback}
                        className="inline-flex items-center gap-1 text-[#721B2E] font-medium hover:underline"
                      >
                        <Square className="w-3 h-3 fill-current" /> Stop
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void speakMessage(msg)}
                        className="inline-flex items-center gap-1 text-[#1D6F72] font-medium hover:underline"
                      >
                        <Volume2 className="w-3 h-3" /> Replay
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {voiceState === 'Thinking' && (
          <div className="flex items-start">
            <div className="bg-[#F5EFE6] border border-[#E6DDD0] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-[#574B4F]">
              Understanding & preparing response...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Real-time Voice Activity & Editable Transcript Strip */}
      {(voiceState !== 'Idle' && voiceState !== 'Completed') || editableTranscript !== null || voiceError ? (
        <div className="shrink-0 px-3 py-2 border-t border-[#E6DDD0] bg-[#FAF7F2] space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#721B2E]">
              State: <span className="font-mono">{voiceState}</span>
            </span>

            {voiceState === 'Listening' && (
              <div className="flex items-center gap-2">
                <div className="flex items-end gap-0.5 h-6" aria-label="Live microphone level">
                  {audioLevels.map((h, idx) => (
                    <span
                      key={idx}
                      className="w-1 rounded-full bg-[#721B2E] transition-all duration-75"
                      style={{ height: `${h}px` }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => stopRecording(true)}
                  className="text-[11px] text-[#6B5E62] hover:text-[#1F1A1C] underline"
                >
                  Cancel
                </button>
              </div>
            )}

            {voiceState === 'Speaking' && (
              <button
                type="button"
                onClick={stopPlayback}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#721B2E]"
              >
                <Square className="w-3 h-3 fill-current" /> Stop Audio
              </button>
            )}
          </div>

          {editableTranscript !== null && (
            <div className="bg-white border border-[#D8CEC0] rounded-lg p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#6B5E62]">
                <span>Review & edit transcription ({LANGUAGE_CAPABILITIES[transcriptLang].nativeName}):</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditableTranscript(null);
                    void startRecording();
                  }}
                  className="inline-flex items-center gap-1 text-[#721B2E] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" /> Retry
                </button>
              </div>
              <textarea
                rows={2}
                value={editableTranscript}
                onChange={(e) => setEditableTranscript(e.target.value)}
                className="w-full text-xs p-1.5 rounded border border-[#E6DDD0] focus:outline-none focus:border-[#721B2E]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditableTranscript(null)}
                  className="px-2.5 py-1 text-xs text-[#574B4F] hover:text-[#1F1A1C]"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => void sendMessage(editableTranscript)}
                  className="px-2.5 py-1 text-xs font-semibold rounded bg-[#721B2E] text-white inline-flex items-center gap-1"
                >
                  <Check className="w-3 h-3" /> Send
                </button>
              </div>
            </div>
          )}

          {voiceError && (
            <div role="alert" className="flex items-start gap-2 text-[11px] text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] rounded-lg p-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="break-words min-w-0 flex-1">{voiceError}</span>
            </div>
          )}
        </div>
      ) : null}

      {/* Contained Input Area — Send & Mic stay strictly inside the panel */}
      <form
        onSubmit={handleSubmitForm}
        className="shrink-0 p-3 border-t border-[#E6DDD0] bg-[#FAF7F2]/80"
      >
        <div className="flex items-end gap-1.5 bg-white border border-[#D8CEC0] focus-within:border-[#721B2E] rounded-xl p-1.5 min-w-0">
          <button
            type="button"
            onClick={() => (voiceState === 'Listening' ? stopRecording(false) : void startRecording())}
            aria-label={voiceState === 'Listening' ? 'Stop recording' : 'Start voice input'}
            disabled={voiceState === 'Transcribing' || voiceState === 'Thinking'}
            className={`shrink-0 h-9 w-9 rounded-lg flex items-center justify-center transition-colors ${
              voiceState === 'Listening'
                ? 'bg-[#B91C1C] text-white'
                : 'bg-[#F5EFE6] text-[#721B2E] hover:bg-[#EAE0D0]'
            } disabled:opacity-50`}
          >
            {voiceState === 'Listening' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <label htmlFor="companion-message-input" className="sr-only">
            Message PULSEORA Companion
          </label>
          <textarea
            id="companion-message-input"
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(inputText);
              }
            }}
            placeholder="Ask in English, ಕನ್ನಡ, हिन्दी, or ತುಳು..."
            className="flex-1 min-w-0 resize-none bg-transparent px-2 py-2 text-sm text-[#1F1A1C] placeholder:text-[#8A7B7F] focus:outline-none max-h-24"
          />

          <button
            type="submit"
            aria-label="Send message"
            disabled={!inputText.trim() || voiceState === 'Thinking'}
            className="shrink-0 h-9 w-9 rounded-lg bg-[#721B2E] hover:bg-[#5A1423] text-white flex items-center justify-center transition-colors disabled:opacity-40"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-1.5 text-[10.5px] text-[#6B5E62] text-center">
          Supportive guidance only · Not a diagnosis · India 112
        </p>
      </form>
    </aside>
  );
};

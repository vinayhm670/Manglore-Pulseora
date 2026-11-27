import { GoogleGenAI } from '@google/genai';
import {
  buildMultilingualSystemPrompt,
  detectMessageLanguage,
  LANGUAGE_CAPABILITIES,
  normalizeMultilingualText,
} from '../src/lib/language.ts';
import type { LanguagePreference, SupportedLanguageCode } from '../src/types/pulseora.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface CompanionChatParams {
  message: string;
  preferredLanguage: LanguagePreference;
  conversationHistory: { role: 'user' | 'assistant'; text: string; language?: SupportedLanguageCode }[];
  authorizedHealthSummary?: string;
}

export async function generateCompanionReply(params: CompanionChatParams) {
  const cleanMessage = normalizeMultilingualText(params.message);
  const lastAssistantLang = [...params.conversationHistory]
    .reverse()
    .find((m) => m.role === 'assistant')?.language;

  const detection = detectMessageLanguage(cleanMessage, params.preferredLanguage, lastAssistantLang);
  const targetLang = detection.language;
  const capability = LANGUAGE_CAPABILITIES[targetLang];

  if (detection.needsClarification) {
    return {
      reply:
        'Could you clarify which language you prefer (English, ಕನ್ನಡ, हिन्दी, or ತುಳು) and share a bit more about how you are feeling?',
      detectedLanguage: targetLang,
      detection,
      capabilities: capability,
      model: 'language-clarification',
      disclaimer: 'Supportive guidance only — not a medical diagnosis.',
    };
  }

  const ai = getGeminiClient();
  const systemInstruction = buildMultilingualSystemPrompt(
    targetLang,
    detection,
    params.authorizedHealthSummary
  );

  const historyContents = params.conversationHistory.slice(-10).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: normalizeMultilingualText(msg.text) }],
  }));

  historyContents.push({
    role: 'user',
    parts: [{ text: cleanMessage }],
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: historyContents,
    config: {
      systemInstruction,
    },
  });

  const replyText = normalizeMultilingualText(response.text ?? '');
  if (!replyText) {
    throw new Error('EMPTY_MODEL_RESPONSE');
  }

  return {
    reply: replyText,
    detectedLanguage: targetLang,
    detection,
    capabilities: capability,
    model: 'gemini-4-hydrogen',
    disclaimer: 'Supportive wellness guidance only — not a medical diagnosis.',
  };
}

export async function transcribeCompanionAudio(params: {
  audioBase64: string;
  mimeType: string;
  preferredLanguage: LanguagePreference;
}) {
  if (params.preferredLanguage === 'tcy') {
    return {
      supported: false,
      transcript: '',
      detectedLanguage: 'tcy' as SupportedLanguageCode,
      capabilities: LANGUAGE_CAPABILITIES.tcy,
      error:
        'Verified Tulu (tcy-IN) speech-to-text is not currently supported. Please type your message in Tulu or switch voice input to English, Kannada, or Hindi.',
    };
  }

  const ai = getGeminiClient();

  const langHint =
    params.preferredLanguage === 'hi'
      ? 'The speaker is speaking Hindi (hi-IN). Transcribe accurately in Hindi Devanagari script (देवनागरी), preserving numbers and mixed English medical terms if spoken.'
      : params.preferredLanguage === 'kn'
        ? 'The speaker is speaking Kannada (kn-IN). Transcribe accurately in Kannada script (ಕನ್ನಡ), preserving numbers and clinical terms.'
        : params.preferredLanguage === 'en'
          ? 'The speaker is speaking Indian English (en-IN). Transcribe accurately.'
          : 'Auto-detect whether the speaker is speaking English, Kannada (ಕನ್ನಡ), or Hindi (हिन्दी Devanagari). Transcribe verbatim in the original spoken script without translating to English.';

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || 'audio/webm',
            data: params.audioBase64,
          },
        },
        {
          text: `${langHint} Return ONLY the verbatim transcription text with no commentary.`,
        },
      ],
    },
  });

  const transcript = normalizeMultilingualText(response.text ?? '');
  const detection = detectMessageLanguage(transcript, params.preferredLanguage);

  return {
    supported: true,
    transcript,
    detectedLanguage: detection.language,
    detection,
    capabilities: detection.capabilities,
  };
}

const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);

export async function synthesizeCompanionSpeech(params: {
  text: string;
  language: SupportedLanguageCode;
  voiceName?: string;
  speakingStyle?: string;
}) {
  const capability = LANGUAGE_CAPABILITIES[params.language];
  if (capability.ttsSupport === 'unavailable') {
    return {
      supported: false,
      code: 'TTS_UNAVAILABLE',
      message: capability.notes,
      capabilities: capability,
    };
  }

  const ai = getGeminiClient();
  const cleanText = normalizeMultilingualText(params.text).slice(0, 1800);
  const chosenVoice = params.voiceName && ALLOWED_VOICES.has(params.voiceName) ? params.voiceName : 'Kore';

  let styleDirective = 'Warm, clear, empathetic healthcare companion';
  if (params.language === 'hi') {
    styleDirective =
      'Natural Indian Hindi (hi-IN) speaker, clear Devanagari pronunciation, warm empathetic pacing, accurate clinical numbers';
  } else if (params.language === 'kn') {
    styleDirective =
      'Natural Kannada (kn-IN) speaker, clear pronunciation, warm empathetic healthcare pacing';
  } else {
    styleDirective =
      'Natural Indian English (en-IN) speaker, calm and reassuring healthcare tone';
  }

  if (params.speakingStyle && params.speakingStyle.trim()) {
    styleDirective = `${styleDirective}; ${params.speakingStyle.trim()}`;
  }

  const payload = {
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `${styleDirective}: ${cleanText}`,
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: chosenVoice },
        },
      },
    },
  };

  let response;
  try {
    response = await ai.models.generateContent(payload);
  } catch (firstErr) {
    const errText = firstErr instanceof Error ? firstErr.message : String(firstErr);
    if (errText.includes('speechMetadata') || errText.includes('speechConfig')) {
      try {
        const aiAlpha = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          apiVersion: 'v1alpha',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        response = await aiAlpha.models.generateContent(payload);
      } catch {
        return {
          supported: false,
          code: 'TTS_GATEWAY_UNSUPPORTED',
          locale: capability.locale,
          message: `Server neural TTS (${capability.locale}) is not supported by the active API gateway; checking for a verified local ${capability.locale} device voice.`,
          capabilities: capability,
        };
      }
    } else {
      throw firstErr;
    }
  }

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('EMPTY_TTS_AUDIO');
  }

  return {
    supported: true,
    audioBase64: base64Audio,
    mimeType: 'audio/wav',
    locale: capability.locale,
    voiceName: chosenVoice,
    provider: 'gemini-3.8-flash-lite-tts',
  };
}

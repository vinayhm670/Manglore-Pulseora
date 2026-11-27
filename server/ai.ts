import { GoogleGenAI } from '@google/genai';
import {
  buildMultilingualSystemPrompt,
  detectMessageLanguage,
  LANGUAGE_CAPABILITIES,
  normalizeMultilingualText,
} from '../src/lib/language.ts';
import type {
  LanguagePreference,
  MedicationItem,
  MedicationSlotEvaluation,
  MedicationTimeWindowPrediction,
  SupportedLanguageCode,
} from '../src/types/pulseora.ts';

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

export async function generateMedicationGuidance(params: {
  query: string;
  preferredLanguage: LanguagePreference;
  userName: string;
  medications: MedicationItem[];
  evaluations: MedicationSlotEvaluation[];
  predictions: MedicationTimeWindowPrediction[];
}) {
  const cleanQuery = normalizeMultilingualText(params.query);
  const detection = detectMessageLanguage(cleanQuery, params.preferredLanguage);
  const targetLang = detection.language;
  const capability = LANGUAGE_CAPABILITIES[targetLang];

  const scheduleSummary = params.medications
    .map(
      (m) =>
        `- ${m.name} (${m.dosage}): Appearance="${m.appearance}", Purpose="${m.purposePlain}", Meal="${m.mealTiming}", Times=[${m.scheduledTimes.join(', ')}], Critical=${m.criticalMedication}`
    )
    .join('\n');

  const todayStatus = params.evaluations
    .map(
      (e) =>
        `- ${e.medication.name} at ${e.scheduledTime}: ${e.status}${e.earlyWarningReason ? ` (${e.earlyWarningReason})` : ''}`
    )
    .join('\n');

  const predictionSummary = params.predictions
    .map(
      (p) =>
        `- ${p.windowLabel}: adherence ${p.adherenceRatePercent}%, risk=${p.riskLevel}, recommendedNudge=${p.recommendedNudgeTime ?? 'N/A'}`
    )
    .join('\n');

  const baseLangPrompt = buildMultilingualSystemPrompt(targetLang, detection);
  const systemInstruction = `${baseLangPrompt}

Additional Role — PULSEORA SeniorCare Tablet & Schedule Assistant for ${params.userName}:
You help older adults and caregivers understand WHICH tablet matches a description/time and WHEN to take saved tablets safely.
Strict Safety Guardrails:
1. NEVER prescribe new medicines, change dosages, or tell someone to start/stop a prescription medicine.
2. If the user asks about a forgotten/missed tablet: ALWAYS state clearly "Never take a double dose without checking with your doctor or pharmacist", check their saved schedule below, and advise contacting their doctor or caregiver if it is a critical medication.
3. Keep explanations warm, calm, very easy for an elderly person to read (short clear numbered points, large-print style wording).
4. If the user describes a tablet appearance (colour/shape) or asks "which tablet for morning/evening", match it accurately against the SAVED CABINET below. If it is not in the saved cabinet, state clearly that it is not listed in their saved schedule and advise checking the strip label / calling their pharmacist or caregiver.

SAVED TABLET CABINET:
${scheduleSummary || '(No tablets saved yet)'}

TODAY'S DOSE STATUS:
${todayStatus || '(No doses evaluated)'}

ADHERENCE & OPTIMAL TIME PREDICTIONS:
${predictionSummary || '(Insufficient history)'}`;

  const ai = getGeminiClient();
  let answer = '';
  let usedModel = 'gemini-4-hydrogen';

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [{ text: cleanQuery }],
          },
        ],
        config: {
          systemInstruction,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('GEMINI_TIMEOUT_FALLBACK')), 8000)
      ),
    ]);
    answer = normalizeMultilingualText(response.text ?? '');
  } catch (err) {
    const errText = err instanceof Error ? err.message : String(err);
    const isTransient =
      errText.includes('503') ||
      errText.includes('UNAVAILABLE') ||
      errText.includes('429') ||
      errText.includes('GEMINI_TIMEOUT_FALLBACK');
    if (!isTransient) {
      throw err;
    }
  }

  if (!answer) {
    // Deterministic schedule-based fallback using user's actual saved medications when Gemini experiences transient 503 high demand
    usedModel = 'saved-schedule-fallback';
    const qLower = cleanQuery.toLowerCase();
    const matchedMeds = params.medications.filter((m) => {
      const hay = `${m.name} ${m.appearance} ${m.purposePlain} ${m.mealTiming} ${m.scheduledTimes.join(' ')}`.toLowerCase();
      return (
        (qLower.includes('before food') && m.mealTiming === 'Before food') ||
        (qLower.includes('after food') && m.mealTiming === 'After food') ||
        (qLower.includes('bedtime') && m.mealTiming === 'Bedtime') ||
        (qLower.includes('morning') && m.scheduledTimes.some((t) => Number(t.split(':')[0]) < 12)) ||
        (qLower.includes('evening') && m.scheduledTimes.some((t) => Number(t.split(':')[0]) >= 17 && Number(t.split(':')[0]) < 21)) ||
        (qLower.includes('night') && m.scheduledTimes.some((t) => Number(t.split(':')[0]) >= 21)) ||
        qLower.split(/\s+/).some((w) => w.length >= 4 && hay.includes(w))
      );
    });
    const listToShow = matchedMeds.length > 0 ? matchedMeds : params.medications;
    const forgotIntent = /(forgot|miss|late|skip|भूल|मरे|ಮರೆ|तैम|समय)/.test(qLower);

    if (targetLang === 'hi') {
      const lines = listToShow.map(
        (m, idx) => `${idx + 1}. ${m.name} (${m.dosage}) — समय: ${m.scheduledTimes.join(', ')} (${m.mealTiming})। पहचान: ${m.appearance}।`
      );
      answer = `${
        forgotIntent
          ? 'यदि आप गोली लेना भूल गए हैं, तो कृपया डॉक्टर या फार्मासिस्ट से पूछे बिना कभी भी दोहरी (double) खुराक न लें।\n\n'
          : ''
      }आपकी सहेजी गई तालिका के अनुसार:\n${lines.join('\n') || 'अभी कोई गोली सहेजी नहीं गई है।'}`;
    } else if (targetLang === 'kn') {
      const lines = listToShow.map(
        (m, idx) => `${idx + 1}. ${m.name} (${m.dosage}) — ಸಮಯ: ${m.scheduledTimes.join(', ')} (${m.mealTiming}). ಗುರುತು: ${m.appearance}.`
      );
      answer = `${
        forgotIntent
          ? 'ನೀವು ಮಾತ್ರೆ ತೆಗೆದುಕೊಳ್ಳಲು ಮರೆತಿದ್ದರೆ, ದಯವಿಟ್ಟು ವೈದ್ಯರು ಅಥವಾ ಔಷಧಿಗಾರರನ್ನು ಕೇಳದೆ ಎರಡು ಮಾತ್ರೆಗಳನ್ನು ಒಟ್ಟಿಗೆ ತೆಗೆದುಕೊಳ್ಳಬೇಡಿ.\n\n'
          : ''
      }ನಿಮ್ಮ ಉಳಿಸಿದ ವೇಳಾಪಟ್ಟಿಯ ಪ್ರಕಾರ:\n${lines.join('\n') || 'ಯಾವುದೇ ಮಾತ್ರೆಗಳು ಉಳಿಸಲಾಗಿಲ್ಲ.'}`;
    } else {
      const lines = listToShow.map(
        (m, idx) =>
          `${idx + 1}. ${m.name} (${m.dosage}) at ${m.scheduledTimes.join(', ')} — ${m.mealTiming}. Look for: ${m.appearance}. (${m.purposePlain})`
      );
      const highRisk = params.predictions.find((p) => p.riskLevel === 'High');
      answer = `${
        forgotIntent
          ? 'If you forgot a dose: NEVER take a double dose without checking with your doctor or pharmacist first.\n\n'
          : ''
      }Based on your saved tablet cabinet:\n${lines.join('\n') || 'No saved tablets found.'}${
        highRisk ? `\n\nEarly Timing Tip: ${highRisk.insight}` : ''
      }`;
    }
  }

  return {
    answer,
    detectedLanguage: targetLang,
    detection,
    capabilities: capability,
    model: usedModel,
    disclaimer:
      'Schedule & identification support only — never double a missed dose or change tablets without consulting your doctor or pharmacist.',
  };
}

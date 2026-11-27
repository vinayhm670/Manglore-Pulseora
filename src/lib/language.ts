import type {
  LanguageCapability,
  LanguageDetectionResult,
  LanguagePreference,
  SupportedLanguageCode,
} from '../types/pulseora.ts';

export const LANGUAGE_CAPABILITIES: Record<SupportedLanguageCode, LanguageCapability> = {
  en: {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    locale: 'en-IN',
    script: 'Latin',
    textUnderstanding: 'supported',
    textGeneration: 'supported',
    asrSupport: 'supported',
    ttsSupport: 'supported',
    verifiedVoiceIds: ['Kore', 'Zephyr', 'Puck', 'Charon'],
    notes: 'Full text understanding, speech recognition (en-IN / en-US), and natural TTS voice playback.',
  },
  kn: {
    code: 'kn',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    locale: 'kn-IN',
    script: 'Kannada',
    textUnderstanding: 'supported',
    textGeneration: 'supported',
    asrSupport: 'supported',
    ttsSupport: 'supported',
    verifiedVoiceIds: ['Kore', 'Zephyr', 'Puck'],
    notes: 'Preserved Kannada text, kn-IN speech transcription, and Kannada voice synthesis.',
  },
  hi: {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    locale: 'hi-IN',
    script: 'Devanagari',
    textUnderstanding: 'supported',
    textGeneration: 'supported',
    asrSupport: 'supported',
    ttsSupport: 'supported',
    verifiedVoiceIds: ['Kore', 'Zephyr', 'Puck', 'Charon'],
    notes: 'Verified hi-IN locale mapping, Devanagari NFC normalization, Gemini ASR + hi-IN TTS playback.',
  },
  tcy: {
    code: 'tcy',
    name: 'Tulu',
    nativeName: 'ತುಳು',
    locale: 'tcy-IN',
    script: 'Kannada / Latin',
    textUnderstanding: 'best_effort',
    textGeneration: 'best_effort',
    asrSupport: 'unavailable',
    ttsSupport: 'unavailable',
    verifiedVoiceIds: [],
    notes:
      'Best-effort Tulu text conversation is available. Verified Tulu ASR and TTS voices are currently unavailable and are never substituted with Kannada or English voices.',
  },
};

const KANNADA_CHAR_RE = /[\u0C80-\u0CFF]/g;
const DEVANAGARI_CHAR_RE = /[\u0900-\u097F]/g;
const LATIN_WORD_RE = /[a-zA-Z]{2,}/g;

const TULU_KANNADA_MARKERS = [
  'ಎಂಚ',
  'ಉಲ್ಲರ್',
  'ಉಲ್ಲ',
  'ಆವೊಂದುಂಡು',
  'ಆಪುಂಡು',
  'ಇಜ್ಜಿ',
  'ಬೊಕ್ಕ',
  'ಎಂಕ್',
  'ನಿಕ್ಲೆಗ್',
  'ದಾನೆ',
  'ಮಲ್ಪು',
  'ಪನ್ಲೆ',
  'ಬರ್ಪುಂಡು',
  'ತೋಜುಂಡು',
  'ಮಸ್ತ್',
  'ಬೇನೆ',
];

const TULU_ROMAN_MARKERS = [
  'encha',
  'ullar',
  'aavondundu',
  'aapundu',
  'ijji',
  'bokkha',
  'bokka',
  'yenk',
  'nikleg',
  'daane',
  'malpu',
  'panle',
  'barpundu',
];

const HINGLISH_MARKERS = [
  'mujhe',
  'mujhko',
  'bukhar',
  'bukhaar',
  'dard',
  'tabiyat',
  'kaise',
  'kaisa',
  'kaisi',
  'hai',
  'hain',
  'nahi',
  'nahin',
  'kya',
  'sar',
  'sir',
  'chakkar',
  'thakan',
  'thakaan',
  'madad',
  'paani',
  'neend',
  'pet',
  'khansi',
  'sans',
  'saans',
  'dawai',
  'aaj',
  'mera',
  'meri',
  'bahut',
  'kamzori',
];

const KANGLISH_MARKERS = [
  'nanage',
  'nange',
  'tale',
  'novu',
  'hege',
  'hegide',
  'illa',
  'aagide',
  'sustu',
  'jvara',
  'jwara',
  'neeru',
  'niddhe',
  'niddi',
  'tumba',
  'chennagi',
  'gottilla',
  'madadi',
  'dayavittu',
];

const AMBIGUOUS_SHORT_RE = /^(ok|okay|yes|no|hmm|hm|hi|hello|thanks|thank you|1|2|3|4|5|[\d./\s-]+)$/i;

export function normalizeMultilingualText(input: string): string {
  return input.normalize('NFC').trim();
}

export function getCapabilityForLanguage(code: SupportedLanguageCode): LanguageCapability {
  return LANGUAGE_CAPABILITIES[code];
}

export function detectMessageLanguage(
  rawText: string,
  preferredLanguage: LanguagePreference = 'auto',
  contextLanguage?: SupportedLanguageCode
): LanguageDetectionResult {
  const text = normalizeMultilingualText(rawText);

  if (preferredLanguage !== 'auto') {
    const cap = LANGUAGE_CAPABILITIES[preferredLanguage];
    return {
      language: preferredLanguage,
      confidence: 1,
      method: 'explicit_selection',
      isMixedLanguage: false,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  if (!text) {
    const fallback = contextLanguage ?? 'en';
    const cap = LANGUAGE_CAPABILITIES[fallback];
    return {
      language: fallback,
      confidence: 0.3,
      method: 'ambiguous',
      isMixedLanguage: false,
      needsClarification: true,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  const lower = text.toLowerCase();
  const words = lower.split(/[\s,.;:!?()[\]"'/-]+/).filter(Boolean);

  const kannadaCount = (text.match(KANNADA_CHAR_RE) ?? []).length;
  const devanagariCount = (text.match(DEVANAGARI_CHAR_RE) ?? []).length;
  const latinWords = text.match(LATIN_WORD_RE) ?? [];
  const hasLatin = latinWords.length > 0;

  // 1. Check Devanagari (Hindi)
  if (devanagariCount > 0 && devanagariCount >= kannadaCount) {
    const cap = LANGUAGE_CAPABILITIES.hi;
    return {
      language: 'hi',
      confidence: 0.99,
      method: 'script_unicode',
      isMixedLanguage: hasLatin,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  // 2. Check Tulu markers in Kannada script BEFORE pure Kannada
  if (kannadaCount > 0) {
    const tuluScriptHits = TULU_KANNADA_MARKERS.filter((m) => text.includes(m)).length;
    if (tuluScriptHits >= 1) {
      const cap = LANGUAGE_CAPABILITIES.tcy;
      return {
        language: 'tcy',
        confidence: Math.min(0.95, 0.78 + tuluScriptHits * 0.08),
        method: 'lexical_pattern',
        isMixedLanguage: hasLatin,
        needsClarification: false,
        detectedLocale: cap.locale,
        capabilities: cap,
      };
    }

    const cap = LANGUAGE_CAPABILITIES.kn;
    return {
      language: 'kn',
      confidence: 0.99,
      method: 'script_unicode',
      isMixedLanguage: hasLatin,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  // 3. Romanized Tulu / Hinglish / Kanglish detection
  const tuluRomanHits = words.filter((w) => TULU_ROMAN_MARKERS.includes(w)).length;
  if (tuluRomanHits >= 1) {
    const cap = LANGUAGE_CAPABILITIES.tcy;
    return {
      language: 'tcy',
      confidence: Math.min(0.92, 0.72 + tuluRomanHits * 0.08),
      method: 'lexical_pattern',
      isMixedLanguage: latinWords.length > tuluRomanHits,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  const hinglishHits = words.filter((w) => HINGLISH_MARKERS.includes(w)).length;
  const kanglishHits = words.filter((w) => KANGLISH_MARKERS.includes(w)).length;

  if (hinglishHits >= 2 || (hinglishHits === 1 && words.length <= 5)) {
    const cap = LANGUAGE_CAPABILITIES.hi;
    return {
      language: 'hi',
      confidence: Math.min(0.93, 0.72 + hinglishHits * 0.07),
      method: 'lexical_pattern',
      isMixedLanguage: true,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  if (kanglishHits >= 2 || (kanglishHits === 1 && words.length <= 5)) {
    const cap = LANGUAGE_CAPABILITIES.kn;
    return {
      language: 'kn',
      confidence: Math.min(0.93, 0.72 + kanglishHits * 0.07),
      method: 'lexical_pattern',
      isMixedLanguage: true,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  // 4. Short / numeric / ambiguous utterance -> preserve conversation context if available
  if (AMBIGUOUS_SHORT_RE.test(text) && contextLanguage) {
    const cap = LANGUAGE_CAPABILITIES[contextLanguage];
    return {
      language: contextLanguage,
      confidence: 0.65,
      method: 'context_fallback',
      isMixedLanguage: false,
      needsClarification: false,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  if (text.length < 3 && !contextLanguage) {
    const cap = LANGUAGE_CAPABILITIES.en;
    return {
      language: 'en',
      confidence: 0.35,
      method: 'ambiguous',
      isMixedLanguage: false,
      needsClarification: true,
      detectedLocale: cap.locale,
      capabilities: cap,
    };
  }

  // 5. Default Latin English
  const cap = LANGUAGE_CAPABILITIES.en;
  return {
    language: 'en',
    confidence: hasLatin ? 0.92 : 0.6,
    method: hasLatin ? 'script_unicode' : 'ambiguous',
    isMixedLanguage: false,
    needsClarification: !hasLatin && !contextLanguage,
    detectedLocale: cap.locale,
    capabilities: cap,
  };
}

export function buildMultilingualSystemPrompt(
  targetLanguage: SupportedLanguageCode,
  detection: LanguageDetectionResult,
  authorizedHealthSummary?: string
): string {
  const langLabel = LANGUAGE_CAPABILITIES[targetLanguage];
  const baseInstruction =
    'You are PULSEORA, an empathetic multilingual healthcare companion. Identify the language of each incoming user message. Reply in the same language by default. Preserve the original meaning and cultural context. Do not unnecessarily translate messages into English. Never invent medical facts. Provide clear, simple and responsible health guidance. If the language cannot be identified confidently, ask the user to clarify.';

  let languageDirective = '';
  if (targetLanguage === 'hi') {
    languageDirective =
      'CRITICAL LANGUAGE REQUIREMENT: The user is communicating in Hindi (hi-IN). You MUST respond in clear, natural Hindi written in Devanagari script (देवनागरी). Do NOT reply in English unless preserving an essential medical unit or term (e.g., SpO2, mmHg, °C).';
    if (detection.isMixedLanguage) {
      languageDirective +=
        ' The user used natural Hinglish code-mixing; understand the mixed words and respond warmly in accessible Hindi.';
    }
  } else if (targetLanguage === 'kn') {
    languageDirective =
      'CRITICAL LANGUAGE REQUIREMENT: The user is communicating in Kannada (kn-IN). You MUST respond in clear, natural Kannada script (ಕನ್ನಡ). Preserve essential clinical measurements and numbers accurately.';
  } else if (targetLanguage === 'tcy') {
    languageDirective =
      'CRITICAL LANGUAGE REQUIREMENT: The user is communicating in Tulu (tcy-IN). Respond thoughtfully in Tulu (using Kannada script as standard for Tulu) and keep guidance simple and respectful. Note honestly if you are uncertain of a rare dialect term rather than switching to English.';
  } else {
    languageDirective =
      'CRITICAL LANGUAGE REQUIREMENT: Respond in clear, empathetic Indian English (en-IN).';
  }

  const safetyGuardrails = [
    'Never diagnose a medical condition, heart attack, stroke, or psychiatric disorder.',
    'Do not override deterministic alert classifications. Explain readings in calm, plain language.',
    'If the user expresses severe chest pain, fainting, trouble breathing, severe pelvic pain with fever, or self-harm danger, immediately urge contacting human emergency help (112 in India; Tele-MANAS 14416 for mental health crisis).',
    `Active Language Profile: ${langLabel.name} (${langLabel.locale}).`,
  ].join('\n');

  const contextBlock = authorizedHealthSummary
    ? `\n\nAuthorized User Wellness Context (use only if relevant, keep private):\n${authorizedHealthSummary}`
    : '';

  return `${baseInstruction}\n\n${languageDirective}\n\n${safetyGuardrails}${contextBlock}`;
}

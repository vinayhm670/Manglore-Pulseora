import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMultilingualSystemPrompt,
  detectMessageLanguage,
  LANGUAGE_CAPABILITIES,
} from './language.ts';

test('detects English, Kannada, Hindi Devanagari, Hinglish, and Tulu accurately', () => {
  const en = detectMessageLanguage('My resting heart rate feels high today.', 'auto');
  assert.equal(en.language, 'en');
  assert.equal(en.detectedLocale, 'en-IN');

  const kn = detectMessageLanguage('ನನಗೆ ಸ್ವಲ್ಪ ತಲೆನೋವು ಮತ್ತು ಸುಸ್ತು ಇದೆ', 'auto');
  assert.equal(kn.language, 'kn');
  assert.equal(kn.detectedLocale, 'kn-IN');
  assert.equal(kn.capabilities.ttsSupport, 'supported');

  const hi = detectMessageLanguage('मुझे आज हल्का बुखार और थकान महसूस हो रही है', 'auto');
  assert.equal(hi.language, 'hi');
  assert.equal(hi.detectedLocale, 'hi-IN');
  assert.equal(hi.capabilities.asrSupport, 'supported');
  assert.equal(hi.capabilities.ttsSupport, 'supported');

  const hinglish = detectMessageLanguage('Mujhe aaj bukhar aur sar dard hai', 'auto');
  assert.equal(hinglish.language, 'hi');
  assert.equal(hinglish.isMixedLanguage, true);

  const tulu = detectMessageLanguage('ಎಂಚ ಉಲ್ಲರ್? ಎಂಕ್ ಮಸ್ತ್ ಸುಸ್ತು ಆವೊಂದುಂಡು', 'auto');
  assert.equal(tulu.language, 'tcy');
  assert.equal(tulu.capabilities.textUnderstanding, 'best_effort');
  assert.equal(tulu.capabilities.ttsSupport, 'unavailable');
  assert.equal(tulu.capabilities.asrSupport, 'unavailable');
});

test('explicit language preference overrides auto-detection and switches mid-chat cleanly', () => {
  const forcedHi = detectMessageLanguage('120/80', 'hi', 'en');
  assert.equal(forcedHi.language, 'hi');
  assert.equal(forcedHi.method, 'explicit_selection');

  const switchedEn = detectMessageLanguage('What should I drink for hydration?', 'auto', 'hi');
  assert.equal(switchedEn.language, 'en');

  const shortFollowup = detectMessageLanguage('okay', 'auto', 'kn');
  assert.equal(shortFollowup.language, 'kn');
  assert.equal(shortFollowup.method, 'context_fallback');
});

test('Hindi system prompt strictly instructs Devanagari response and Tulu never claims fake TTS', () => {
  const hiDetection = detectMessageLanguage('मेरा ऑक्सीजन स्तर 97% है', 'auto');
  const prompt = buildMultilingualSystemPrompt('hi', hiDetection);
  assert.match(prompt, /Hindi \(hi-IN\)/);
  assert.match(prompt, /Devanagari/);

  assert.equal(LANGUAGE_CAPABILITIES.tcy.verifiedVoiceIds.length, 0);
  assert.equal(LANGUAGE_CAPABILITIES.hi.locale, 'hi-IN');
  assert.equal(LANGUAGE_CAPABILITIES.kn.locale, 'kn-IN');
});

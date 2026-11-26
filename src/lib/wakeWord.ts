const WAKE_PATTERNS = [
  // Primary: English "hello" and common ASR mishearings / soft-speech variants (broader list)
  /\b(hello|helo|halo|hullo|hallo|hellow|helow|allo|elo|hela|hella|yelo|yello|hollow)\b/,
  // Hindi / Marathi / Kannada scripts
  /(हेलो|हैलो|हलो|हेल्लो|ಹಲೋ|ಹೆಲೋ)/,
  // "hey / hi / hay + Swayam" combos
  /\b(hey|hi|hay)\s+(swayam|svayam|swayum|suyam|sayam|shwayam|swyam|soham|sam)\b/,
  // Swayam standalone (soft trigger)
  /\b(swayam|svayam|swayum|suyam|sayam|shwayam|swyam)\b/,
  // Universal greeting trigger
  /\bnamaste\b/,
]

function isPhoneticallyHello(word: string): boolean {
  // Collapse repeated letters then strip a leading 'h' or 'y' so that
  // browser-ASR low-confidence outputs like "yello", "elo", "helloo",
  // "hollow" all normalize to a canonical form.
  const collapsed = word
    .replace(/(.)\1+/g, '$1') // collapse runs: "helloo" → "helo"
    .replace(/^[hy]/, '')     // strip leading h or y: "helo" → "elo", "yelo" → "elo"
  return (
    collapsed === 'elo' ||
    collapsed === 'alo' ||
    collapsed === 'ulo' ||
    collapsed === 'elow' ||
    collapsed === 'ellow'
  )
}

const DONE_PATTERNS = [
  /\b(i am done|i'm done|im done|that's all|thats all|all done|process it|go ahead|done)\s*[.!?]*$/i,
  /\b(ho gaya|bas|samapt)\s*[.!?]*$/i,
]

function normalizeSpeech(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchesWakeWord(transcript: string): boolean {
  const clean = normalizeSpeech(transcript)
  if (!clean) return false
  if (WAKE_PATTERNS.some((pattern) => pattern.test(clean))) return true
  return clean.split(' ').some(isPhoneticallyHello)
}

export function matchesDonePhrase(transcript: string): boolean {
  const clean = normalizeSpeech(transcript)
  if (!clean) return false
  return DONE_PATTERNS.some((pattern) => pattern.test(clean))
}

export function stripDonePhrase(transcript: string): string {
  let result = transcript.trim()
  for (const pattern of DONE_PATTERNS) {
    result = result.replace(pattern, '').trim()
  }
  return result
}

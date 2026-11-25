const WAKE_PATTERNS = [
  /\b(hello|helo|halo|hullo|hallo|hellow|helow|allo|elo)\b/,
  /(हेलो|हैलो|हलो|हेल्लो|ಹಲೋ|ಹೆಲೋ)/,
  /\b(hey|hi)\s+(swayam|svayam|swayum|suyam|sayam|shwayam|swyam|soham|sam)\b/,
  /\b(swayam|svayam|swayum|suyam|sayam|shwayam|swyam)\b/,
  /\bnamaste\b/,
]

function isPhoneticallyHello(word: string): boolean {
  // Collapse repeated letters and leading 'h' so "helloo", "helo", "elo", "hallo" all normalize cleanly.
  const collapsed = word.replace(/(.)\1+/g, '$1').replace(/^h/, '')
  return collapsed === 'elo' || collapsed === 'alo' || collapsed === 'ulo' || collapsed === 'elow'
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


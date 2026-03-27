import { Chunk } from './chunk'

// Calculate milliseconds per chunk based on WPM and chunk properties
export function calculateChunkDelay(chunk: Chunk, wpm: number, slowModeMultiplier: number = 1): number {
  // Base: words per minute -> milliseconds per word
  const msPerWord = 60000 / wpm
  
  // Calculate base delay based on number of words in chunk
  const baseDelay = msPerWord * chunk.words.length
  
  // Apply slow mode multiplier (when Shift is held)
  let delay = baseDelay * slowModeMultiplier
  
  // Punctuation multipliers
  if (chunk.isSentenceEnd) {
    // Ends with . ! ? → +60% delay
    delay *= 1.6
  } else if (chunk.isClauseEnd) {
    // Ends with , ; : → +25% delay
    delay *= 1.25
  }
  
  // Length multipliers
  const charLength = chunk.text.length
  if (charLength > 28) {
    // > 28 chars → +25%
    delay *= 1.25
  } else if (charLength > 18) {
    // > 18 chars → +15%
    delay *= 1.15
  }
  
  return Math.round(delay)
}


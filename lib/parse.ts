export type WordToken = {
  word: string
  cleanWord: string
  anchorIndex: number
}

// Calculate ORP anchor index
export function calculateAnchorIndex(cleanWord: string): number {
  const len = cleanWord.length
  if (len <= 1) return 0
  if (len <= 3) return 1
  if (len <= 5) return 2
  if (len <= 9) return 3
  if (len <= 13) return 4
  return 5
}

// Tokenize text using whitespace. Preserve punctuation attached to tokens.
// CRITICAL: Never mutate input string. Only read and create new token objects.
export function parseText(input: string): WordToken[] {
  // Trim creates a new string (no mutation)
  const trimmed = input.trim()
  if (!trimmed) return []

  // Split creates a new array (no mutation)
  const tokens = trimmed.split(/\s+/)
  
  // Development logging
  if (process.env.NODE_ENV === 'development') {
    console.log('TOKENS:', tokens)
  }
  
  // Map creates new objects (no mutation of original tokens)
  return tokens.map((word) => {
    // replace() creates a new string (no mutation of word)
    const cleanWord = word.replace(/[^\w]/g, '')
    return {
      word, // Original word preserved exactly
      cleanWord, // New string for anchor calculation
      anchorIndex: calculateAnchorIndex(cleanWord),
    }
  })
}

// Detect if a token ends with punctuation.
export function endsWithPunctuation(word: string): {
  hasPunctuation: boolean
  punctuation: string
  isSentenceEnd: boolean
  isClauseEnd: boolean
} {
  const trimmed = word.trim()
  const lastChar = trimmed[trimmed.length - 1]
  
  const sentenceEnd = /[.!?]/.test(lastChar)
  const clauseEnd = /[,;:]/.test(lastChar)
  
  return {
    hasPunctuation: sentenceEnd || clauseEnd,
    punctuation: sentenceEnd || clauseEnd ? lastChar : '',
    isSentenceEnd: sentenceEnd,
    isClauseEnd: clauseEnd,
  }
}


import { WordToken, calculateAnchorIndex } from './parse'

export type ReadingMode = 'sprint' | 'cascade'

export type Chunk = {
  words: WordToken[]
  text: string
  cleanText: string
  anchorWordIndex: number // Index of the longest word in the chunk
  anchorIndex: number // Anchor position within that word
  endsWithPunctuation: boolean
  punctuation: string
  isSentenceEnd: boolean
  isClauseEnd: boolean
}

// Find the longest word in a chunk (by clean word length)
function findLongestWordIndex(words: WordToken[]): number {
  if (words.length === 0) return 0
  
  let maxLength = 0
  let maxIndex = 0
  
  words.forEach((word, index) => {
    if (word.cleanWord.length > maxLength) {
      maxLength = word.cleanWord.length
      maxIndex = index
    }
  })
  
  return maxIndex
}

function getPunctuationFlags(token: string): {
  endsWithStrongPunctuation: boolean
  endsWithSoftPunctuation: boolean
  punctuation: string
} {
  const endsWithStrongPunctuation = /[.!?]$/.test(token)
  const endsWithSoftPunctuation = /[,;:]$/.test(token)
  const punctuation = endsWithStrongPunctuation || endsWithSoftPunctuation ? token[token.length - 1] : ''
  return { endsWithStrongPunctuation, endsWithSoftPunctuation, punctuation }
}

// Build chunks (one word per chunk for sprint/cascade ORP flow).
// CRITICAL: Split by single space " ", join with single space " " - never collapse or remove spaces
export function buildChunks(tokens: WordToken[], _mode: ReadingMode, originalText: string): Chunk[] {
  if (tokens.length === 0) return []
  
  // Split original text by single space (preserves all spacing)
  const words = originalText.trim().split(' ')
  
  const chunks: Chunk[] = []
  let currentChunkTokens: WordToken[] = []
  let currentChunkStart = 0
  
  const targetChunkSize = 1
  
  // Map tokens to word indices in original text
  let wordIndex = 0
  const tokenToWordIndex = new Map<number, number>() // token index -> word index
  
  for (let tokenIdx = 0; tokenIdx < tokens.length; tokenIdx++) {
    const token = tokens[tokenIdx]
    
    // Find matching word in original text (handle duplicates by tracking position)
    let foundWordIndex = -1
    for (let j = wordIndex; j < words.length; j++) {
      if (words[j] === token.word) {
        foundWordIndex = j
        wordIndex = j + 1
        break
      }
    }
    
    if (foundWordIndex === -1) {
      // Fallback: if we can't find exact match, use token index
      foundWordIndex = tokenIdx
      wordIndex = tokenIdx + 1
    }
    
    tokenToWordIndex.set(tokenIdx, foundWordIndex)
    
    // Start new chunk if this is the first token
    if (currentChunkTokens.length === 0) {
      currentChunkStart = foundWordIndex
    }
    
    currentChunkTokens.push(token)
    
    const reachedTarget = currentChunkTokens.length >= targetChunkSize
    const { endsWithStrongPunctuation, endsWithSoftPunctuation } = getPunctuationFlags(token.word)
    
    if (reachedTarget || endsWithStrongPunctuation || endsWithSoftPunctuation) {
      // Build chunk text by slicing words array and joining with space
      const endIndex = foundWordIndex + 1
      const chunkText = words.slice(currentChunkStart, endIndex).join(' ')
      
      // Create chunk
      const chunk = createChunkFromText(currentChunkTokens, chunkText)
      chunks.push(chunk)
      
      currentChunkTokens = []
      currentChunkStart = foundWordIndex + 1
    }
  }
  
  // Handle remaining tokens
  if (currentChunkTokens.length > 0) {
    const lastTokenIdx = tokens.length - 1
    const lastWordIdx = tokenToWordIndex.get(lastTokenIdx) ?? lastTokenIdx
    const endIndex = lastWordIdx + 1
    const chunkText = words.slice(currentChunkStart, endIndex).join(' ')
    const chunk = createChunkFromText(currentChunkTokens, chunkText)
    chunks.push(chunk)
  }
  
  // Development logging
  if (process.env.NODE_ENV === 'development') {
    console.log('CHUNKS:', chunks.map(c => c.text))
  }
  
  return chunks
}

// Create chunk from tokens and pre-built text (ensures text matches exactly)
function createChunkFromText(words: WordToken[], text: string): Chunk {
  // Use the provided text (which was built from words.slice().join(' '))
  const cleanText = words.map((w) => w.cleanWord).join(' ')
  
  const anchorWordIndex = findLongestWordIndex(words)
  const anchorWord = words[anchorWordIndex]
  const anchorIndex = calculateAnchorIndex(anchorWord.cleanWord)
  
  const lastToken = words[words.length - 1]?.word ?? ''
  const { endsWithStrongPunctuation, endsWithSoftPunctuation, punctuation } = getPunctuationFlags(lastToken)
  
  return {
    words,
    text, // Use the pre-built text (guaranteed to have correct spacing)
    cleanText,
    anchorWordIndex,
    anchorIndex,
    endsWithPunctuation: endsWithStrongPunctuation || endsWithSoftPunctuation,
    punctuation,
    isSentenceEnd: endsWithStrongPunctuation,
    isClauseEnd: endsWithSoftPunctuation,
  }
}

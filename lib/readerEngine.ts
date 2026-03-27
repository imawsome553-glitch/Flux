// Strict token-based reader engine - NO character-level manipulation
// All operations work on word tokens only

export type ReadingMode = 'sprint' | 'cascade'

// Tokenize text into word array - NO character manipulation
export function tokenize(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

// Build chunks as arrays of tokens - NO string joining here
// Cascade uses same 1-word chunks as Sprint (ORP rendering)
export function buildChunks(tokens: string[], _mode: ReadingMode): string[][] {
  if (tokens.length === 0) return []
  
  const chunks: string[][] = []
  let currentChunk: string[] = []
  
  // Sprint and Cascade both use one word per chunk (ORP display).
  const targetSize = 1
  
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    currentChunk.push(token)
    
    // Check punctuation boundaries
    const strongPunctuation = /[.!?]$/.test(token)
    const softPunctuation = /[,;:]$/.test(token)
    
    const reachedTarget = currentChunk.length >= targetSize
    
    // Break on punctuation or target size
    if (reachedTarget || strongPunctuation || softPunctuation) {
      chunks.push([...currentChunk]) // Copy array, don't mutate
      currentChunk = []
    }
  }
  
  // Handle remaining tokens
  if (currentChunk.length > 0) {
    chunks.push([...currentChunk])
  }
  
  return chunks
}

// Convert chunk array to display text - ONLY place where join happens
export function chunkToText(chunk: string[]): string {
  return chunk.join(' ')
}


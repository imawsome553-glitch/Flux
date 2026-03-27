// Re-export types and functions from parse.ts for backward compatibility
export type { WordToken } from './parse'
export { parseText, calculateAnchorIndex } from './parse'

// Generate title from text (first 6-10 words)
export function generateTitle(text: string): string {
  const words = text.trim().split(/\s+/).filter(w => w.length > 0)
  const titleWords = words.slice(0, 10)
  const title = titleWords.join(' ')
  return title.length > 60 ? title.substring(0, 60) + '...' : title || 'Untitled'
}

// Get snippet (first 120 chars)
export function getSnippet(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ')
  return cleaned.length > 120 ? cleaned.substring(0, 120) + '...' : cleaned
}

// Calculate estimated time remaining in minutes
export function getEstimatedTimeRemaining(currentIndex: number, totalWords: number, wpm: number): number {
  const remaining = totalWords - currentIndex
  return Math.ceil((remaining / wpm) * 60) // in seconds, convert to minutes
}

// Format time in minutes/seconds
export function formatTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`
  }
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
}




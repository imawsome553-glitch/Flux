// Safe, client-only storage layer with crash-proof JSON parsing
// CRITICAL: After big Cursor edits, run `npm run clean` then `npm run dev`

export type LibraryItem = {
  id: string
  title: string
  text: string
  createdAt: number
  updatedAt: number
  wordCount: number
  lastIndex: number
  lastWpm: number
  lastOpenedAt: number
}

// Storage version for migration
const STORAGE_VERSION = 1
const STORAGE_KEY = 'sr_library_v1'
const MAX_ITEMS = 30

// Storage data structure with versioning
type StorageData = {
  version: number
  items: LibraryItem[]
}

// Safe JSON.parse - only place where JSON.parse is allowed
export function safeJsonParse<T>(raw: string | null, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

// Get from storage with full error handling and type guards
export function getFromStorage<T>(key: string, fallback: T): T {
  // Client-side only guard
  if (typeof window === 'undefined') return fallback
  
  const raw = window.localStorage.getItem(key)
  let parsed: T
  
  try {
    parsed = raw ? JSON.parse(raw) : fallback
  } catch {
    // Remove corrupted key on parse failure
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore removal errors
    }
    if (process.env.NODE_ENV === 'development') {
      console.log('[storage]', key, 'PARSE_ERROR -> fallback')
    }
    return fallback
  }
  
  // Type guards: ensure parsed matches fallback type
  if (Array.isArray(fallback) && !Array.isArray(parsed)) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore removal errors
    }
    if (process.env.NODE_ENV === 'development') {
      console.log('[storage]', key, 'TYPE_MISMATCH (expected array) -> fallback')
    }
    return fallback
  }
  
  if (!Array.isArray(fallback) && typeof fallback === 'object' && fallback !== null) {
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      try {
        window.localStorage.removeItem(key)
      } catch {
        // Ignore removal errors
      }
      if (process.env.NODE_ENV === 'development') {
        console.log('[storage]', key, 'TYPE_MISMATCH (expected object) -> fallback')
      }
      return fallback
    }
  }
  
  // Debug log in dev mode
  if (process.env.NODE_ENV === 'development') {
    console.log('[storage]', key, parsed)
  }
  
  return parsed
}

// Set to storage (client-only, safe stringify)
export function setToStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return
  
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.error(`Failed to write to storage (${key}):`, error)
  }
}

// Remove from storage (client-only)
export function removeFromStorage(key: string): void {
  if (typeof window === 'undefined') return
  
  try {
    window.localStorage.removeItem(key)
  } catch (error) {
    console.error(`Failed to remove from storage (${key}):`, error)
  }
}

// Validate LibraryItem structure
function isValidLibraryItem(item: any): item is LibraryItem {
  if (!item || typeof item !== 'object') return false
  
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.text === 'string' &&
    typeof item.createdAt === 'number' &&
    typeof item.updatedAt === 'number' &&
    typeof item.wordCount === 'number' &&
    typeof item.lastIndex === 'number' &&
    typeof item.lastWpm === 'number' &&
    typeof item.lastOpenedAt === 'number'
  )
}

// Validate and sanitize library items array
function validateLibraryItems(items: any): LibraryItem[] {
  if (!Array.isArray(items)) return []
  return items.filter(isValidLibraryItem)
}

// Load library data with versioning and migration
function loadLibraryData(): StorageData {
  const defaultData: StorageData = { version: STORAGE_VERSION, items: [] }
  
  const data = getFromStorage<StorageData>(STORAGE_KEY, defaultData)
  
  // Validate structure
  if (!data || typeof data !== 'object') {
    console.warn('Invalid storage data structure, resetting')
    setToStorage(STORAGE_KEY, defaultData)
    return defaultData
  }
  
  // Check version - if mismatch, reset to empty
  if (data.version !== STORAGE_VERSION) {
    console.warn(`Storage version mismatch (${data.version} vs ${STORAGE_VERSION}), resetting`)
    setToStorage(STORAGE_KEY, defaultData)
    return defaultData
  }
  
  // Validate items array
  if (!Array.isArray(data.items)) {
    console.warn('Items is not an array, resetting')
    setToStorage(STORAGE_KEY, defaultData)
    return defaultData
  }
  
  // Validate and sanitize items
  const validItems = validateLibraryItems(data.items)
  
  // If some items were invalid, save the cleaned version
  if (validItems.length !== data.items.length) {
    console.warn(`Removed ${data.items.length - validItems.length} invalid items`)
    setToStorage(STORAGE_KEY, { version: STORAGE_VERSION, items: validItems })
  }
  
  return { version: STORAGE_VERSION, items: validItems }
}

// Save library data
function saveLibraryData(data: StorageData): void {
  setToStorage(STORAGE_KEY, data)
}

// Public API
export function getLibraryItems(): LibraryItem[] {
  const data = loadLibraryData()
  return data.items
}

export function saveLibraryItem(item: LibraryItem): void {
  // Validate item before saving
  if (!isValidLibraryItem(item)) {
    console.error('Invalid library item, cannot save:', item)
    return
  }
  
  const data = loadLibraryData()
  const existingIndex = data.items.findIndex(i => i.id === item.id)
  
  if (existingIndex >= 0) {
    data.items[existingIndex] = item
  } else {
    data.items.unshift(item)
  }
  
  // Keep only the newest MAX_ITEMS
  const sorted = data.items.sort((a, b) => b.updatedAt - a.updatedAt)
  data.items = sorted.slice(0, MAX_ITEMS)
  
  saveLibraryData(data)
}

export function deleteLibraryItem(id: string): void {
  if (!id || typeof id !== 'string') {
    console.error('Invalid id for deletion:', id)
    return
  }
  
  const data = loadLibraryData()
  data.items = data.items.filter(i => i.id !== id)
  saveLibraryData(data)
}

export function createLibraryItem(text: string, title?: string): LibraryItem {
  const now = Date.now()
  const wordCount = text.trim().split(/\s+/).filter(w => w.length > 0).length
  
  return {
    id: `item-${now}-${Math.random().toString(36).substr(2, 9)}`,
    title: title || generateTitle(text),
    text,
    createdAt: now,
    updatedAt: now,
    wordCount,
    lastIndex: 0,
    lastWpm: 300,
    lastOpenedAt: now,
  }
}

function generateTitle(text: string): string {
  const words = text.trim().split(/\s+/).filter(w => w.length > 0)
  const titleWords = words.slice(0, 10)
  const title = titleWords.join(' ')
  return title.length > 60 ? title.substring(0, 60) + '...' : title || 'Untitled'
}

// Breakdown types and storage
export type BreakdownMode = 'study' | 'self_improvement' | 'overview'

export type Section = {
  heading: string
  summary: string
  key_points: string[]
  reader_script: string
}

export type Breakdown = {
  title: string
  sections: Section[]
}

export type BreakdownHistoryItem = {
  id: string
  title: string
  createdAt: number
  mode: BreakdownMode
  sectionsCount: number
}

const BREAKDOWN_KEY = 'sr_breakdown_v1'
const BREAKDOWN_HISTORY_KEY = 'sr_breakdown_history_v1'
const MAX_HISTORY_ITEMS = 20

// Validate Breakdown structure
function isValidBreakdown(data: any): data is Breakdown {
  if (!data || typeof data !== 'object') return false
  if (typeof data.title !== 'string') return false
  if (!Array.isArray(data.sections)) return false
  
  // Validate each section
  return data.sections.every((section: any) => {
    return (
      section &&
      typeof section === 'object' &&
      typeof section.heading === 'string' &&
      typeof section.summary === 'string' &&
      Array.isArray(section.key_points) &&
      section.key_points.every((point: any) => typeof point === 'string') &&
      typeof section.reader_script === 'string'
    )
  })
}

// Get current breakdown with strict validation
export function getCurrentBreakdown(): Breakdown | null {
  const fallback: Breakdown = { title: '', sections: [] }
  const data = getFromStorage<Breakdown>(BREAKDOWN_KEY, fallback)
  
  // If we got the fallback, return null (no breakdown)
  if (data === fallback && data.title === '' && data.sections.length === 0) {
    return null
  }
  
  // Validate shape
  if (!isValidBreakdown(data)) {
    if (process.env.NODE_ENV === 'development') {
      console.log('[storage]', BREAKDOWN_KEY, 'INVALID_SHAPE -> removing')
    }
    removeFromStorage(BREAKDOWN_KEY)
    return null
  }
  
  return data
}

// Save current breakdown
export function saveCurrentBreakdown(breakdown: Breakdown, mode: BreakdownMode): void {
  setToStorage(BREAKDOWN_KEY, breakdown)
  
  // Add to history
  const history = getFromStorage<BreakdownHistoryItem[]>(BREAKDOWN_HISTORY_KEY, [])
  const newItem: BreakdownHistoryItem = {
    id: `breakdown-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    title: breakdown.title,
    createdAt: Date.now(),
    mode,
    sectionsCount: breakdown.sections.length
  }
  
  const updatedHistory = [newItem, ...history].slice(0, MAX_HISTORY_ITEMS)
  setToStorage(BREAKDOWN_HISTORY_KEY, updatedHistory)
}

// Validate BreakdownHistoryItem structure
function isValidHistoryItem(item: any): item is BreakdownHistoryItem {
  if (!item || typeof item !== 'object') return false
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.createdAt === 'number' &&
    typeof item.mode === 'string' &&
    ['study', 'self_improvement', 'overview'].includes(item.mode) &&
    typeof item.sectionsCount === 'number'
  )
}

// Get breakdown history with strict validation
export function getBreakdownHistory(): BreakdownHistoryItem[] {
  const fallback: BreakdownHistoryItem[] = []
  const data = getFromStorage<BreakdownHistoryItem[]>(BREAKDOWN_HISTORY_KEY, fallback)
  
  // Validate it's an array
  if (!Array.isArray(data)) {
    if (process.env.NODE_ENV === 'development') {
      console.log('[storage]', BREAKDOWN_HISTORY_KEY, 'NOT_ARRAY -> removing')
    }
    removeFromStorage(BREAKDOWN_HISTORY_KEY)
    return fallback
  }
  
  // Validate each item
  const validItems = data.filter(isValidHistoryItem)
  
  // If some items were invalid, save cleaned version
  if (validItems.length !== data.length) {
    if (process.env.NODE_ENV === 'development') {
      console.log('[storage]', BREAKDOWN_HISTORY_KEY, `Removed ${data.length - validItems.length} invalid items`)
    }
    setToStorage(BREAKDOWN_HISTORY_KEY, validItems)
  }
  
  return validItems
}

// Clear current breakdown
export function clearCurrentBreakdown(): void {
  removeFromStorage(BREAKDOWN_KEY)
}

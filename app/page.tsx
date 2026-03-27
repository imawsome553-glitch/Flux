'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { tokenize, buildChunks, chunkToText, ReadingMode } from '@/lib/readerEngine'
import { Breakdown, BreakdownMode, Section, getCurrentBreakdown, saveCurrentBreakdown, clearCurrentBreakdown } from '@/lib/storage'

// Simple anchor index calculation
function getAnchorIndex(cleanWord: string): number {
  const len = cleanWord.length
  if (len <= 1) return 0
  if (len <= 5) return 1
  if (len <= 9) return 2
  return 3
}

// Render chunk with ORP highlighting - anchor letter fixed at horizontal center
// Layout: leftText | anchorLetter | rightText.
function renderChunkWithORP(chunkText: string) {
  const words = chunkText.split(' ')

  let longestWordIndex = 0
  let maxCleanLength = 0
  words.forEach((word, i) => {
    const cleanWord = word.replace(/[^\w]/g, '')
    if (cleanWord.length > maxCleanLength) {
      maxCleanLength = cleanWord.length
      longestWordIndex = i
    }
  })

  const longestWord = words[longestWordIndex]
  const cleanWord = longestWord.replace(/[^\w]/g, '')
  const anchorIndex = getAnchorIndex(cleanWord)

  const safeAnchorIndex = Math.min(anchorIndex, Math.max(cleanWord.length - 1, 0))

  const anchorLeft = longestWord.slice(0, safeAnchorIndex)
  const anchorLetter = longestWord[safeAnchorIndex] || ''
  const anchorRight = longestWord.slice(safeAnchorIndex + 1)

  const leftWords = words.slice(0, longestWordIndex).join(' ')
  const rightWords = words.slice(longestWordIndex + 1).join(' ')

  const leftPart = [leftWords, anchorLeft].filter((s) => s && s.length > 0).join(' ')

  const rightPart = [anchorRight, rightWords].filter((s) => s && s.length > 0).join(' ')

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center',
        width: '100%',
        fontSize: '72px',
        lineHeight: 1.1,
        fontFamily: 'Georgia, "Times New Roman", serif',
        letterSpacing: '-0.01em',
      }}
    >
      <span
        style={{
          textAlign: 'right',
          paddingRight: '0.02em',
          whiteSpace: 'pre',
          color: '#F5F5F5',
        }}
      >
        {leftPart}
      </span>
      <span
        style={{
          color: '#EF4444',
          fontWeight: 700,
          textAlign: 'center',
        }}
      >
        {anchorLetter}
      </span>
      <span
        style={{
          textAlign: 'left',
          paddingLeft: '0.02em',
          whiteSpace: 'pre',
          color: '#F5F5F5',
        }}
      >
        {rightPart}
      </span>
    </div>
  )
}

type ViewMode = 'input' | 'breakdown' | 'reader'

export default function Home() {
  // Input state
  const [text, setText] = useState('')
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('study')
  const [viewMode, setViewMode] = useState<ViewMode>('input')
  
  // Breakdown state
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null)
  const [selectedSectionIndex, setSelectedSectionIndex] = useState(0)
  const [isLoadingBreakdown, setIsLoadingBreakdown] = useState(false)
  const [breakdownError, setBreakdownError] = useState<string | null>(null)
  
  // Reader state
  const [tokens, setTokens] = useState<string[]>([])
  const [chunks, setChunks] = useState<string[][]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [wpm, setWpm] = useState(300)
  const [readingMode, setReadingMode] = useState<ReadingMode>('sprint')
  const [slowModeActive, setSlowModeActive] = useState(false)
  const [lastChunkIndex, setLastChunkIndex] = useState(-1)
  // Cascade: reset offset so "words shown" = currentIndex - cascadeResetOffset; Reset sets this to currentIndex
  const [cascadeResetOffset, setCascadeResetOffset] = useState(0)
  // Cascade settings (used when readingMode === 'cascade')
  const [cascadeStartWpm, setCascadeStartWpm] = useState(220)
  const [cascadeEndWpm, setCascadeEndWpm] = useState(800)
  const [cascadeStepWpm, setCascadeStepWpm] = useState(80)
  const [cascadeWordsPerStep, setCascadeWordsPerStep] = useState(30)
  const [showSectionComplete, setShowSectionComplete] = useState(false)
  const [activeSectionIndex, setActiveSectionIndex] = useState(0)
  
  const timerRef = useRef<number | null>(null)
  const startTimeRef = useRef<number | null>(null)
  const expectedTimeRef = useRef<number>(0)
  const shiftKeyRef = useRef<boolean>(false)

  // Load breakdown from storage on mount
  useEffect(() => {
    const stored = getCurrentBreakdown()
    if (stored) {
      setBreakdown(stored)
    }
  }, [])

  // Handle AI Breakdown
  const handleBreakdown = async () => {
    if (!text.trim()) return
    
    setIsLoadingBreakdown(true)
    setBreakdownError(null)
    
    try {
      const response = await fetch('/api/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode: breakdownMode })
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to generate breakdown')
      }
      
      const result: Breakdown = await response.json()
      setBreakdown(result)
      saveCurrentBreakdown(result, breakdownMode)
      setViewMode('breakdown')
      setSelectedSectionIndex(0)
    } catch (error) {
      console.error('Breakdown error:', error)
      setBreakdownError(error instanceof Error ? error.message : 'Failed to generate breakdown')
    } finally {
      setIsLoadingBreakdown(false)
    }
  }

  // Cascade: compute WPM from words shown (0-based count since reset)
  const getCascadeWpm = useCallback((wordsShown: number): number => {
    const steps = Math.floor(wordsShown / cascadeWordsPerStep)
    const raw = cascadeStartWpm + steps * cascadeStepWpm
    return Math.min(raw, cascadeEndWpm)
  }, [cascadeStartWpm, cascadeEndWpm, cascadeStepWpm, cascadeWordsPerStep])

  // Start reading from raw text
  const handleStart = () => {
    const tokenized = tokenize(text)
    if (tokenized.length === 0) return
    
    const builtChunks = buildChunks(tokenized, readingMode)
    
    setTokens(tokenized)
    setChunks(builtChunks)
    setCurrentIndex(0)
    setViewMode('reader')
    setIsPlaying(true)
    setLastChunkIndex(-1)
    setActiveSectionIndex(-1) // -1 means raw text mode
    setCascadeResetOffset(0)
  }

  // Start reading a section from breakdown
  const handleStartSection = (sectionIndex: number) => {
    if (!breakdown) return
    
    const section = breakdown.sections[sectionIndex]
    const tokenized = tokenize(section.reader_script)
    if (tokenized.length === 0) return
    
    const builtChunks = buildChunks(tokenized, readingMode)
    
    setTokens(tokenized)
    setChunks(builtChunks)
    setCurrentIndex(0)
    setViewMode('reader')
    setIsPlaying(true)
    setLastChunkIndex(-1)
    setActiveSectionIndex(sectionIndex)
    setShowSectionComplete(false)
    setCascadeResetOffset(0)
  }

  // Play/Pause toggle
  const togglePlayPause = useCallback(() => {
    setIsPlaying(prev => !prev)
  }, [])

  // Navigate chunks
  const goToChunk = useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(index, chunks.length - 1))
    setCurrentIndex(clamped)
    setLastChunkIndex(clamped)
    if (clamped === chunks.length - 1) {
      setIsPlaying(false)
      // Check if we're in section mode and show completion
      if (activeSectionIndex >= 0 && breakdown) {
        setShowSectionComplete(true)
      }
    }
  }, [chunks.length, activeSectionIndex, breakdown])

  const goBack = useCallback(() => goToChunk(currentIndex - 1), [currentIndex, goToChunk])
  const goForward = useCallback(() => goToChunk(currentIndex + 1), [currentIndex, goToChunk])
  const goBack5 = useCallback(() => goToChunk(currentIndex - 5), [currentIndex, goToChunk])
  const goForward5 = useCallback(() => goToChunk(currentIndex + 5), [currentIndex, goToChunk])
  const replayLastChunk = useCallback(() => {
    if (lastChunkIndex >= 0) {
      goToChunk(lastChunkIndex)
    }
  }, [lastChunkIndex, goToChunk])

  // Navigate sections
  const goToNextSection = useCallback(() => {
    if (!breakdown || activeSectionIndex < 0) return
    const nextIndex = activeSectionIndex + 1
    if (nextIndex < breakdown.sections.length) {
      handleStartSection(nextIndex)
    }
  }, [breakdown, activeSectionIndex])

  const goToPrevSection = useCallback(() => {
    if (!breakdown || activeSectionIndex <= 0) return
    const prevIndex = activeSectionIndex - 1
    handleStartSection(prevIndex)
  }, [breakdown, activeSectionIndex])

  // Calculate delay for chunk (simple WPM-based). In Cascade mode pass effective WPM.
  const calculateDelay = (chunk: string[], wpmOverride?: number): number => {
    const effectiveWpm = wpmOverride ?? wpm
    const msPerWord = 60000 / effectiveWpm
    const baseDelay = msPerWord * chunk.length

    // Apply slow mode multiplier (not used in cascade per spec, but harmless)
    let delay = baseDelay * (slowModeActive ? 1.3 : 1.0)

    // Punctuation multipliers
    const lastToken = chunk[chunk.length - 1] || ''
    if (/[.!?]$/.test(lastToken)) {
      delay *= 1.6
    } else if (/[,;:]$/.test(lastToken)) {
      delay *= 1.25
    }

    return Math.round(delay)
  }

  // Timer logic using requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || chunks.length === 0) {
      if (timerRef.current) {
        cancelAnimationFrame(timerRef.current)
        timerRef.current = null
      }
      return
    }

    const animate = (timestamp: number) => {
      setCurrentIndex(currentIdx => {
        const currentChunk = chunks[currentIdx]
        if (!currentChunk) return currentIdx

        const cascadeWpm = readingMode === 'cascade'
          ? getCascadeWpm(Math.max(0, currentIdx - cascadeResetOffset))
          : undefined

        if (startTimeRef.current === null) {
          startTimeRef.current = timestamp
          const delay = calculateDelay(currentChunk, cascadeWpm)
          expectedTimeRef.current = timestamp + delay
          return currentIdx
        }

        if (timestamp >= expectedTimeRef.current) {
          if (currentIdx < chunks.length - 1) {
            const nextIndex = currentIdx + 1
            setLastChunkIndex(currentIdx)

            // Calculate delay for next chunk (Cascade uses next index for WPM)
            const nextChunk = chunks[nextIndex]
            if (nextChunk) {
              const nextCascadeWpm = readingMode === 'cascade'
                ? getCascadeWpm(Math.max(0, nextIndex - cascadeResetOffset))
                : undefined
              const nextDelay = calculateDelay(nextChunk, nextCascadeWpm)
              expectedTimeRef.current = timestamp + nextDelay
            }
            startTimeRef.current = timestamp

            return nextIndex
          } else {
            setIsPlaying(false)
            if (activeSectionIndex >= 0 && breakdown) {
              setShowSectionComplete(true)
            }
            return currentIdx
          }
        }

        return currentIdx
      })

      timerRef.current = requestAnimationFrame(animate)
    }

    startTimeRef.current = null
    expectedTimeRef.current = 0
    timerRef.current = requestAnimationFrame(animate)

    return () => {
      if (timerRef.current) {
        cancelAnimationFrame(timerRef.current)
        timerRef.current = null
      }
    }
  }, [isPlaying, wpm, chunks, slowModeActive, readingMode, activeSectionIndex, breakdown, getCascadeWpm, cascadeResetOffset])

  // Reset timer when wpm or mode changes
  useEffect(() => {
    if (isPlaying) {
      startTimeRef.current = null
      expectedTimeRef.current = 0
    }
  }, [wpm, isPlaying, readingMode])

  // Rebuild chunks when mode changes
  useEffect(() => {
    if (tokens.length > 0 && viewMode === 'reader') {
      const builtChunks = buildChunks(tokens, readingMode)
      setChunks(builtChunks)
      if (currentIndex >= builtChunks.length) {
        setCurrentIndex(builtChunks.length - 1)
      }
    }
  }, [readingMode, tokens, viewMode, currentIndex])

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (viewMode === 'input' || viewMode === 'breakdown') return
      
      if (e.code === 'Space') {
        e.preventDefault()
        togglePlayPause()
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault()
        if (e.shiftKey) {
          goBack5()
        } else {
          goBack()
        }
      } else if (e.code === 'ArrowRight') {
        e.preventDefault()
        if (e.shiftKey) {
          goForward5()
        } else {
          goForward()
        }
      } else if (e.code === 'KeyR' && !e.shiftKey) {
        e.preventDefault()
        replayLastChunk()
      } else if (e.key === 'Shift') {
        shiftKeyRef.current = true
        setSlowModeActive(true)
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        shiftKeyRef.current = false
        setSlowModeActive(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [viewMode, togglePlayPause, goBack, goForward, goBack5, goForward5, replayLastChunk])

  // Input View
  if (viewMode === 'input') {
    const wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0
    const estimatedMinutes = wpm > 0 && wordCount > 0 ? wordCount / wpm : 0
    const estimatedTimeLabel = estimatedMinutes < 1 && estimatedMinutes > 0
      ? `~${Math.ceil(estimatedMinutes * 60)} sec`
      : estimatedMinutes >= 1
        ? `~${Math.round(estimatedMinutes)} min`
        : '—'

    const breakdownModeLabels: Record<BreakdownMode, string> = {
      study: 'Study',
      self_improvement: 'Self-Improvement',
      overview: 'Overview',
    }
    const breakdownModeDescriptions: Record<BreakdownMode, string> = {
      study: 'Preserves meaning, structure, and key concepts.',
      self_improvement: 'More actionable and performance-focused.',
      overview: 'Fast summary for quick understanding.',
    }
    const readingModeLabels: Record<ReadingMode, string> = {
      sprint: 'Sprint',
      cascade: 'Cascade',
    }
    const readingModeDescriptions: Record<ReadingMode, string> = {
      sprint: 'Fastest mode. One word at a time.',
      cascade: 'Automatically ramps speed as you read.',
    }

    const segmentButtonInactive = 'bg-[#111111] text-[#A1A1AA] hover:bg-[#1A1A1A] border border-transparent rounded-xl px-4 py-3 font-medium transition-all duration-150'
    const segmentButtonActive = 'bg-blue-500 text-white shadow-md shadow-blue-500/20 scale-[1.01] border border-transparent rounded-xl px-4 py-3 font-medium transition-all duration-150'

    return (
      <main className="min-h-screen bg-[#000000] px-6 py-10">
        <div className="max-w-4xl mx-auto">
          <div className="bg-[#0A0A0A] border border-[#1F1F1F] rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.35)] p-8 md:p-10">
            {/* Flux header */}
            <div className="flex flex-col items-center mb-10">
              <img
                src="/flux-logo.png"
                alt="Flux logo"
                width="72"
                height="72"
                className="mb-4"
              />

              <h1
                className="
                  text-5xl md:text-6xl
                  font-semibold
                  tracking-[-0.03em]
                  bg-gradient-to-r from-blue-400 to-blue-600
                  bg-clip-text text-transparent
                  text-center
                "
              >
                Flux
              </h1>

              <p className="text-lg text-slate-400 mt-1 text-center">
                Speed Reader
              </p>

              <p className="text-sm text-slate-500 mt-2 text-center">
                Read faster. Learn better. Stay focused.
              </p>
            </div>

            {/* Textarea */}
            <div className="mt-8">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste your text here..."
                className="w-full min-h-[260px] rounded-xl bg-[#050505] border border-[#1F1F1F] px-5 py-4 text-[#F5F5F5] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-blue-500/70 focus:border-blue-500 resize-none text-base transition-all duration-150"
              />
              <div className="mt-2 flex justify-between items-center text-sm text-[#A1A1AA]">
                <span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
                <span>Paste notes, slides, articles, or study text</span>
              </div>
            </div>

            {/* Breakdown Mode */}
            <div className="mt-8">
              <label className="text-xs uppercase tracking-[0.14em] font-medium text-[#A1A1AA] mb-3 block">
                Breakdown Mode
              </label>
              <div className="grid grid-cols-3 gap-3">
                <button
                  onClick={() => setBreakdownMode('study')}
                  className={breakdownMode === 'study' ? segmentButtonActive : segmentButtonInactive}
                >
                  Study
                </button>
                <button
                  onClick={() => setBreakdownMode('self_improvement')}
                  className={breakdownMode === 'self_improvement' ? segmentButtonActive : segmentButtonInactive}
                >
                  Self-Improvement
                </button>
                <button
                  onClick={() => setBreakdownMode('overview')}
                  className={breakdownMode === 'overview' ? segmentButtonActive : segmentButtonInactive}
                >
                  Overview
                </button>
              </div>
            </div>

            {/* Reading Mode */}
            <div className="mt-8">
              <label className="text-xs uppercase tracking-[0.14em] font-medium text-[#A1A1AA] mb-3 block">
                Reading Mode
              </label>
              <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
                <button
                  onClick={() => setReadingMode('sprint')}
                  className={readingMode === 'sprint' ? segmentButtonActive : segmentButtonInactive}
                >
                  Sprint
                </button>
                <button
                  onClick={() => setReadingMode('cascade')}
                  className={readingMode === 'cascade' ? segmentButtonActive : segmentButtonInactive}
                >
                  Cascade
                </button>
              </div>
            </div>

            {/* Cascade settings - only when Cascade mode selected */}
            {readingMode === 'cascade' && (
              <div className="mt-6 p-5 bg-[#111111] border border-[#1F1F1F] rounded-xl">
                <h3 className="text-xs uppercase tracking-[0.14em] font-medium text-[#A1A1AA] mb-3">Cascade settings</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#A1A1AA]">Start WPM</label>
                    <input
                      type="number"
                      min={60}
                      max={600}
                      value={cascadeStartWpm}
                      onChange={(e) => setCascadeStartWpm(Number(e.target.value) || 220)}
                      className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-[#1F1F1F] rounded-xl text-[#F5F5F5] text-sm focus:ring-2 focus:ring-blue-500/70 focus:border-blue-500 focus:outline-none transition-all duration-150"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#A1A1AA]">End WPM</label>
                    <input
                      type="number"
                      min={100}
                      max={1200}
                      value={cascadeEndWpm}
                      onChange={(e) => setCascadeEndWpm(Number(e.target.value) || 800)}
                      className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-[#1F1F1F] rounded-xl text-[#F5F5F5] text-sm focus:ring-2 focus:ring-blue-500/70 focus:border-blue-500 focus:outline-none transition-all duration-150"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#A1A1AA]">Step WPM</label>
                    <input
                      type="number"
                      min={20}
                      max={200}
                      value={cascadeStepWpm}
                      onChange={(e) => setCascadeStepWpm(Number(e.target.value) || 80)}
                      className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-[#1F1F1F] rounded-xl text-[#F5F5F5] text-sm focus:ring-2 focus:ring-blue-500/70 focus:border-blue-500 focus:outline-none transition-all duration-150"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[#A1A1AA]">Words per step</label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={cascadeWordsPerStep}
                      onChange={(e) => setCascadeWordsPerStep(Number(e.target.value) || 30)}
                      className="w-full px-3 py-2.5 bg-[#0A0A0A] border border-[#1F1F1F] rounded-xl text-[#F5F5F5] text-sm focus:ring-2 focus:ring-blue-500/70 focus:border-blue-500 focus:outline-none transition-all duration-150"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Primary / Secondary actions */}
            <div className="mt-8 flex gap-4">
              <button
                onClick={handleBreakdown}
                disabled={!text.trim() || isLoadingBreakdown}
                className="flex-1 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-500 disabled:shadow-none text-white font-semibold rounded-xl py-3.5 transition-all duration-150 shadow-md shadow-blue-500/20 disabled:scale-100"
              >
                {isLoadingBreakdown ? 'Processing...' : 'AI Break Down'}
              </button>
              <button
                onClick={handleStart}
                disabled={!text.trim()}
                className="flex-1 bg-[#111111] hover:bg-[#1A1A1A] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#111111] text-[#F5F5F5] font-semibold rounded-xl py-3.5 border border-[#1F1F1F] transition-all duration-150 disabled:scale-100"
              >
                Start Reading
              </button>
            </div>

            {/* Mode preview / info row */}
            <div className="mt-6 bg-[#111111] border border-[#1F1F1F] rounded-xl px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#A1A1AA]">
                <span>Breakdown: {breakdownModeLabels[breakdownMode]}</span>
                <span>Reading: {readingModeLabels[readingMode]}</span>
                <span>Estimated time: {estimatedTimeLabel}</span>
              </div>
              <p className="mt-2 text-sm text-[#A1A1AA]">
                {breakdownModeDescriptions[breakdownMode]} {readingModeDescriptions[readingMode]}
              </p>
            </div>

            {breakdownError && (
              <div className="mt-6 p-4 bg-red-900/30 border border-[#1F1F1F] rounded-xl text-red-300 text-sm">
                Error: {breakdownError}
              </div>
            )}
          </div>
        </div>
      </main>
    )
  }

  // Breakdown View
  if (viewMode === 'breakdown' && breakdown) {
    const selectedSection = breakdown.sections[selectedSectionIndex]

    return (
      <main className="min-h-screen flex flex-col bg-[#000000] p-6">
        <div className="max-w-6xl mx-auto w-full">
          <div className="mb-6">
            <button
              onClick={() => {
                setViewMode('input')
                clearCurrentBreakdown()
                setBreakdown(null)
              }}
              className="text-[#A1A1AA] hover:text-[#F5F5F5] text-sm mb-4 transition-colors"
            >
              ← Back to Input
            </button>
            <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5] mb-1">{breakdown.title}</h1>
            <p className="text-[#A1A1AA] text-sm">{breakdown.sections.length} sections</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Sections List */}
            <div className="bg-[#0A0A0A] rounded-xl shadow-lg border border-[#1F1F1F] p-6">
              <h2 className="text-lg font-semibold tracking-tight text-[#F5F5F5] mb-4">Sections</h2>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {breakdown.sections.map((section, index) => (
                  <button
                    key={index}
                    onClick={() => setSelectedSectionIndex(index)}
                    className={`w-full text-left p-3 rounded-lg transition-colors ${
                      selectedSectionIndex === index
                        ? 'bg-blue-500 text-white hover:bg-blue-600'
                        : 'bg-[#111111] text-[#F5F5F5] hover:bg-[#1A1A1A]'
                    }`}
                  >
                    <div className="font-semibold text-base">{section.heading}</div>
                    <div className="text-xs text-[#A1A1AA] mt-1 line-clamp-2">{section.summary}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Right: Section Preview */}
            <div className="bg-[#0A0A0A] rounded-xl shadow-lg border border-[#1F1F1F] p-6">
              <h2 className="text-lg font-semibold tracking-tight text-[#F5F5F5] mb-4">
                {selectedSection?.heading || 'Select a section'}
              </h2>

              {selectedSection && (
                <>
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-[#A1A1AA] mb-2">Summary</h3>
                    <p className="text-[#A1A1AA] text-sm">{selectedSection.summary}</p>
                  </div>

                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-[#A1A1AA] mb-2">Key Points</h3>
                    <ul className="list-disc list-inside text-[#A1A1AA] text-sm space-y-1">
                      {selectedSection.key_points.map((point, i) => (
                        <li key={i}>{point}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex gap-4 mt-6">
                    <button
                      onClick={() => handleStartSection(0)}
                      className="flex-1 bg-blue-500 hover:bg-blue-600 text-white rounded-lg px-5 py-2.5 font-medium transition-colors"
                    >
                      Start Section 1
                    </button>
                    <button
                      onClick={() => handleStartSection(selectedSectionIndex)}
                      className="flex-1 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg px-5 py-2.5 font-medium transition-colors"
                    >
                      Read This Section
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    )
  }

  // Reader View
  const currentChunk = chunks[currentIndex]
  const chunkText = currentChunk ? chunkToText(currentChunk) : ''
  const currentSection = activeSectionIndex >= 0 && breakdown ? breakdown.sections[activeSectionIndex] : null

  // Cascade derived state (only meaningful when readingMode === 'cascade')
  const cascadeWordsShown = Math.max(0, currentIndex - cascadeResetOffset)
  const currentCascadeWpm = readingMode === 'cascade' ? getCascadeWpm(cascadeWordsShown) : 0
  const wordsUntilNextIncrease = readingMode === 'cascade'
    ? cascadeWordsPerStep - (cascadeWordsShown % cascadeWordsPerStep)
    : 0

  return (
    <main className="min-h-screen flex flex-col bg-[#000000]">
      {/* Section Complete Modal */}
      {showSectionComplete && breakdown && activeSectionIndex >= 0 && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
          <div className="bg-[#0A0A0A] rounded-xl shadow-lg border border-[#1F1F1F] p-8 text-center max-w-md">
            <h2 className="text-2xl font-semibold tracking-tight text-[#F5F5F5] mb-2">Section Complete</h2>
            <p className="text-[#A1A1AA] mb-6">{breakdown.sections[activeSectionIndex].heading}</p>
            <div className="flex gap-4 justify-center">
              <button
                onClick={() => {
                  setShowSectionComplete(false)
                  handleStartSection(activeSectionIndex)
                }}
                className="px-5 py-2.5 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg font-medium transition-colors"
              >
                Replay Section
              </button>
              {activeSectionIndex < breakdown.sections.length - 1 ? (
                <button
                  onClick={() => {
                    setShowSectionComplete(false)
                    goToNextSection()
                  }}
                  className="px-5 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-medium transition-colors"
                >
                  Next Section
                </button>
              ) : (
                <button
                  onClick={() => {
                    setShowSectionComplete(false)
                    setViewMode('breakdown')
                    setIsPlaying(false)
                  }}
                  className="px-5 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-medium transition-colors"
                >
                  Back to Breakdown
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reader View */}
      <div className="flex-1 flex items-center justify-center p-6">
        {chunkText ? (
          <div className="flex flex-col items-center justify-center w-full bg-[#0A0A0A] rounded-xl shadow-lg border border-[#1F1F1F] p-8" style={{ minHeight: '200px' }}>
            {/* Section Header */}
            {currentSection && (
              <div className="mb-4 text-center">
                <div className="text-sm text-[#A1A1AA] uppercase tracking-tight mb-1">
                  Section {activeSectionIndex + 1} of {breakdown?.sections.length}
                </div>
                <div className="text-lg font-semibold tracking-tight text-[#F5F5F5]">{currentSection.heading}</div>
              </div>
            )}

            {/* Cascade mode: current WPM and words until next increase */}
            {readingMode === 'cascade' && (
              <div className="mb-4 text-center space-y-1">
                <div className="text-base font-medium text-[#F5F5F5]">
                  Cascade Mode — {currentCascadeWpm} WPM
                </div>
                <div className="text-sm text-[#A1A1AA]">
                  Next increase in {wordsUntilNextIncrease} words
                </div>
              </div>
            )}

            <div
              className="font-serif text-6xl font-light relative text-center tracking-tight"
              style={{ width: '800px', position: 'relative', color: '#F5F5F5', fontFamily: 'Georgia, "Times New Roman", serif', letterSpacing: '-0.01em' }}
            >
              <div className="flex items-center justify-center">
                {renderChunkWithORP(chunkText)}
              </div>
            </div>

            {/* Mode label and hint */}
            <div className="mt-6 text-center space-y-1">
              <div className="text-sm text-[#A1A1AA] uppercase tracking-tight">
                {readingMode === 'sprint' && 'Sprint Mode'}
                {readingMode === 'cascade' && 'Cascade Mode'}
              </div>
              <div className="text-xs text-[#A1A1AA] italic">
                {readingMode === 'cascade' ? 'Speed ramps as you read' : 'Comprehension-first reading'}
              </div>
            </div>

            {/* DEV OVERLAY */}
            {process.env.NODE_ENV === 'development' && (
              <div className="mt-4 p-4 bg-[#111111] border border-[#1F1F1F] rounded-lg text-xs text-[#A1A1AA] font-mono max-w-2xl">
                <div className="text-[#A1A1AA] mb-1">DEBUG chunkText:</div>
                <div className="break-words">{chunkText}</div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-2xl text-[#A1A1AA]">No chunks to display</div>
        )}
      </div>

      {/* Controls */}
      <div className="bg-[#0A0A0A] border-t border-[#1F1F1F] p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          {/* Section Navigation (only in breakdown mode) */}
          {activeSectionIndex >= 0 && breakdown && (
            <div className="flex items-center justify-center gap-4">
              <button
                onClick={goToPrevSection}
                disabled={activeSectionIndex === 0}
                className="px-5 py-2.5 bg-[#111111] hover:bg-[#1A1A1A] disabled:bg-[#111111] disabled:text-[#A1A1AA] disabled:cursor-not-allowed text-[#F5F5F5] rounded-lg font-medium transition-colors"
              >
                ← Prev Section
              </button>
              <span className="text-sm text-[#A1A1AA]">
                Section {activeSectionIndex + 1} / {breakdown.sections.length}
              </span>
              <button
                onClick={goToNextSection}
                disabled={activeSectionIndex >= breakdown.sections.length - 1}
                className="px-5 py-2.5 bg-[#111111] hover:bg-[#1A1A1A] disabled:bg-[#111111] disabled:text-[#A1A1AA] disabled:cursor-not-allowed text-[#F5F5F5] rounded-lg font-medium transition-colors"
              >
                Next Section →
              </button>
            </div>
          )}

          {/* Reading mode: cycle Sprint ↔ Cascade */}
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <span className="text-sm text-[#A1A1AA]">Mode:</span>
            <button
              onClick={() => {
                const order: ReadingMode[] = ['sprint', 'cascade']
                const i = order.indexOf(readingMode)
                setReadingMode(order[(i + 1) % order.length])
              }}
              className="rounded-full px-4 py-1.5 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] text-sm font-medium transition-colors capitalize"
            >
              {readingMode}
            </button>
            {readingMode === 'cascade' && (
              <button
                onClick={() => setCascadeResetOffset(currentIndex)}
                className="rounded-lg px-4 py-1.5 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] text-sm font-medium transition-colors"
              >
                Reset Cascade
              </button>
            )}
            {slowModeActive && (
              <span className="text-xs text-amber-400">Slow Mode Active</span>
            )}
          </div>

          {/* Progress Bar */}
          <div className="space-y-2">
            <div className="flex justify-between text-sm text-[#A1A1AA]">
              <span>Progress</span>
              <span>{currentIndex + 1} / {chunks.length}</span>
            </div>
            <input
              type="range"
              min="0"
              max={Math.max(0, chunks.length - 1)}
              value={currentIndex}
              onChange={(e) => goToChunk(Number(e.target.value))}
              className="w-full h-2 bg-[#1F1F1F] rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
          </div>

          {/* WPM Control */}
          <div className="space-y-2">
            <div className="flex justify-between text-sm text-[#A1A1AA]">
              <span>Speed (WPM)</span>
              <span>{wpm}</span>
            </div>
            <input
              type="range"
              min="100"
              max="1200"
              step="50"
              value={wpm}
              onChange={(e) => setWpm(Number(e.target.value))}
              className="w-full h-2 bg-[#1F1F1F] rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
          </div>

          {/* Navigation Buttons */}
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <button
              onClick={goBack5}
              className="px-3 py-2 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg transition-colors text-sm font-medium"
              title="Back 5 chunks (Shift+Left)"
            >
              -5
            </button>
            <button
              onClick={goBack}
              className="px-4 py-2 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg transition-colors font-medium"
              title="Back 1 chunk (Left)"
            >
              ←
            </button>
            <button
              onClick={replayLastChunk}
              className="px-4 py-2 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg transition-colors font-medium"
              title="Replay last chunk (R)"
            >
              ↺
            </button>
            <button
              onClick={togglePlayPause}
              className="px-8 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-medium transition-colors"
              title="Play/Pause (Space)"
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              onClick={goForward}
              className="px-4 py-2 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg transition-colors font-medium"
              title="Forward 1 chunk (Right)"
            >
              →
            </button>
            <button
              onClick={goForward5}
              className="px-3 py-2 bg-[#111111] hover:bg-[#1A1A1A] text-[#F5F5F5] rounded-lg transition-colors text-sm font-medium"
              title="Forward 5 chunks (Shift+Right)"
            >
              +5
            </button>
          </div>

          {/* Back Button */}
          <button
            onClick={() => {
              setIsPlaying(false)
              if (activeSectionIndex >= 0 && breakdown) {
                setViewMode('breakdown')
              } else {
                setViewMode('input')
              }
              setCurrentIndex(0)
              setShowSectionComplete(false)
            }}
            className="w-full py-2 text-[#A1A1AA] hover:text-[#F5F5F5] text-sm transition-colors"
          >
            ← Back {activeSectionIndex >= 0 ? 'to Breakdown' : 'to Input'}
          </button>

          {/* Hotkeys Hint */}
          <div className="text-center text-xs text-[#A1A1AA] space-y-1">
            <div>Space: Play/Pause | ← →: Navigate | Shift+← →: ±5 | R: Replay | Hold Shift: Slow Mode</div>
          </div>
        </div>
      </div>
    </main>
  )
}

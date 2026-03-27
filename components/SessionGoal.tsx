'use client'

import { useState, useEffect } from 'react'
import { formatTime } from '@/lib/text'

type SessionGoalProps = {
  isPlaying: boolean
  onSessionComplete?: () => void
}

const SESSION_DURATION = 5 * 60 // 5 minutes in seconds

export default function SessionGoal({ isPlaying, onSessionComplete }: SessionGoalProps) {
  const [isEnabled, setIsEnabled] = useState(false)
  const [startTime, setStartTime] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [isComplete, setIsComplete] = useState(false)

  useEffect(() => {
    if (!isEnabled || !isPlaying) {
      if (isPlaying && isEnabled && startTime === null) {
        setStartTime(Date.now())
        setIsComplete(false)
      }
      return
    }

    const interval = setInterval(() => {
      if (startTime) {
        const elapsedSeconds = Math.floor((Date.now() - startTime) / 1000)
        setElapsed(elapsedSeconds)
        
        if (elapsedSeconds >= SESSION_DURATION && !isComplete) {
          setIsComplete(true)
          onSessionComplete?.()
        }
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [isEnabled, isPlaying, startTime, isComplete, onSessionComplete])

  const reset = () => {
    setStartTime(null)
    setElapsed(0)
    setIsComplete(false)
  }

  const progress = isEnabled ? Math.min((elapsed / SESSION_DURATION) * 100, 100) : 0
  const remaining = Math.max(SESSION_DURATION - elapsed, 0)

  if (!isEnabled) {
    return (
      <button
        onClick={() => setIsEnabled(true)}
        className="px-4 py-2 text-sm bg-gray-800/50 hover:bg-gray-800 border border-gray-700 rounded-lg text-gray-400 hover:text-gray-300 transition-colors"
      >
        + Start 5-min Focus Session
      </button>
    )
  }

  return (
    <div className="px-4 py-3 bg-gray-800/50 border border-gray-700 rounded-lg">
      {isComplete ? (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-green-400 font-semibold">✓ Session Complete!</span>
            <span className="text-sm text-gray-400">Great focus session</span>
          </div>
          <button
            onClick={reset}
            className="text-xs text-gray-400 hover:text-gray-300 underline"
          >
            Reset
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">Focus Session</span>
            <span className="text-gray-300 font-medium">{formatTime(remaining)} remaining</span>
          </div>
          <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-green-500 rounded-full transition-all duration-1000"
              style={{ width: `${progress}%` }}
            />
          </div>
          <button
            onClick={() => setIsEnabled(false)}
            className="text-xs text-gray-500 hover:text-gray-400"
          >
            Disable
          </button>
        </div>
      )}
    </div>
  )
}







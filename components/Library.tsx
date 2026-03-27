'use client'

import { useState, useEffect, useMemo } from 'react'
import { LibraryItem, getLibraryItems, deleteLibraryItem, createLibraryItem, saveLibraryItem } from '@/lib/storage'
import { getSnippet, formatTime } from '@/lib/text'

type LibraryProps = {
  onSelectItem: (item: LibraryItem) => void
  onNewText: () => void
  currentItemId?: string
}

export default function Library({ onSelectItem, onNewText, currentItemId }: LibraryProps) {
  const [items, setItems] = useState<LibraryItem[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [isOpen, setIsOpen] = useState(true)

  useEffect(() => {
    setItems(getLibraryItems())
    
    // Listen for storage changes (from other tabs)
    const handleStorageChange = () => {
      setItems(getLibraryItems())
    }
    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return items
    
    const query = searchQuery.toLowerCase()
    return items.filter(item => 
      item.title.toLowerCase().includes(query) ||
      item.text.toLowerCase().includes(query)
    )
  }, [items, searchQuery])

  const handleContinue = (item: LibraryItem) => {
    onSelectItem(item)
  }

  const handleRestart = (item: LibraryItem) => {
    const updated = { ...item, lastIndex: 0, updatedAt: Date.now() }
    saveLibraryItem(updated)
    setItems(getLibraryItems())
    onSelectItem(updated)
  }

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (window.confirm('Delete this item from your library?')) {
      deleteLibraryItem(id)
      setItems(getLibraryItems())
    }
  }

  const getProgressPercent = (item: LibraryItem): number => {
    if (item.wordCount === 0) return 0
    return Math.round((item.lastIndex / item.wordCount) * 100)
  }

  const getEstimatedTime = (item: LibraryItem): string => {
    const remaining = item.wordCount - item.lastIndex
    const seconds = Math.ceil((remaining / item.lastWpm) * 60)
    return formatTime(seconds)
  }

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-gray-800/90 backdrop-blur-sm border border-gray-700 rounded-lg text-gray-300 hover:text-white transition-colors"
        aria-label="Toggle library"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Sidebar */}
      <aside
        className={`
          fixed lg:static inset-y-0 left-0 z-40
          w-80 bg-gray-900/95 backdrop-blur-xl border-r border-gray-800
          transform transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
          flex flex-col
          shadow-2xl
        `}
      >
        {/* Header */}
        <div className="p-4 border-b border-gray-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-white">Library</h2>
            <button
              onClick={() => setIsOpen(false)}
              className="lg:hidden p-1 text-gray-400 hover:text-white"
              aria-label="Close library"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          
          {/* Search */}
          <div className="relative">
            <input
              type="text"
              placeholder="Search library..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-4 py-2 pl-10 bg-gray-800/50 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <svg className="absolute left-3 top-2.5 w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          {/* New Text Button */}
          <button
            onClick={onNewText}
            className="mt-3 w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            + New Text
          </button>
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredItems.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              {searchQuery ? 'No items found' : 'Your library is empty'}
            </div>
          ) : (
            filteredItems.map((item) => {
              const progress = getProgressPercent(item)
              const isActive = item.id === currentItemId
              
              return (
                <div
                  key={item.id}
                  className={`
                    p-4 rounded-lg border transition-all cursor-pointer
                    ${isActive 
                      ? 'bg-blue-600/20 border-blue-500/50 shadow-lg shadow-blue-500/10' 
                      : 'bg-gray-800/50 border-gray-700 hover:bg-gray-800 hover:border-gray-600'
                    }
                  `}
                  onClick={() => handleContinue(item)}
                >
                  {/* Title */}
                  <h3 className="font-semibold text-white mb-1 line-clamp-2">{item.title}</h3>
                  
                  {/* Snippet */}
                  <p className="text-sm text-gray-400 mb-3 line-clamp-2">{getSnippet(item.text)}</p>
                  
                  {/* Stats */}
                  <div className="flex items-center justify-between text-xs text-gray-500 mb-3">
                    <span>{item.wordCount} words</span>
                    <span>{getEstimatedTime(item)} remaining</span>
                  </div>
                  
                  {/* Progress Bar */}
                  {progress > 0 && (
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                        <span>Progress</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 bg-gray-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full transition-all"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  )}
                  
                  {/* Actions */}
                  <div className="flex gap-2">
                    {item.lastIndex > 0 ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleContinue(item)
                        }}
                        className="flex-1 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        Continue
                      </button>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleContinue(item)
                        }}
                        className="flex-1 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        Start
                      </button>
                    )}
                    <button
                      onClick={(e) => handleRestart(item)}
                      className="px-3 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 text-white rounded transition-colors focus:outline-none focus:ring-2 focus:ring-gray-500"
                      title="Restart from beginning"
                    >
                      ↻
                    </button>
                    <button
                      onClick={(e) => handleDelete(item.id, e)}
                      className="px-3 py-1.5 text-sm bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
                      title="Delete"
                    >
                      ×
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </aside>

      {/* Overlay for mobile */}
      {isOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-30"
          onClick={() => setIsOpen(false)}
        />
      )}
    </>
  )
}


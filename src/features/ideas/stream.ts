export const PAGE_SIZE = 30

interface StreamMemory {
  query: string
  searchOpen: boolean
  activeTag: string | null
  visibleCount: number
  /** The thought just written, so the stream can hand its card a visible arrival. */
  justAddedId: string | null
}

/**
 * Opening a thought swaps the stream for a page. The search that found the
 * thought, the tag that narrowed the stream and how far it had been unfolded
 * are still the reader's context, so they come back with the list.
 */
export const streamMemory: StreamMemory = {
  query: '',
  searchOpen: false,
  activeTag: null,
  visibleCount: PAGE_SIZE,
  justAddedId: null,
}

/**
 * A thought written on its own page must be visible when the stream comes
 * back: its card arrives as new, and the list starts over unfiltered so an
 * old search cannot hide what was just written.
 */
export function rememberNewIdea(id: string): void {
  streamMemory.justAddedId = id
  streamMemory.query = ''
  streamMemory.searchOpen = false
  streamMemory.activeTag = null
  streamMemory.visibleCount = PAGE_SIZE
}

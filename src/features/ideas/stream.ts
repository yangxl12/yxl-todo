export const PAGE_SIZE = 30

interface StreamMemory {
  activeTag: string | null
  visibleCount: number
  /** The thought just written, so the stream can hand its card a visible arrival. */
  justAddedId: string | null
}

/**
 * Restore the tag filter and pagination when returning from a thought.
 */
export const streamMemory: StreamMemory = {
  activeTag: null,
  visibleCount: PAGE_SIZE,
  justAddedId: null,
}

/**
 * A thought written on its own page must be visible when the stream comes
 * back, so reset the tag filter and pagination.
 */
export function rememberNewIdea(id: string): void {
  streamMemory.justAddedId = id
  streamMemory.activeTag = null
  streamMemory.visibleCount = PAGE_SIZE
}

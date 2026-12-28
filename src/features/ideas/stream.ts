export const PAGE_SIZE = 30

export type IdeaFilter = { type: 'tag' | 'date'; value: string } | null

interface StreamMemory {
  filter: IdeaFilter
  visibleCount: number
  /** The thought just written, so the stream can hand its card a visible arrival. */
  justAddedId: string | null
}

/**
 * Restore the filter and pagination when returning from a thought.
 */
export const streamMemory: StreamMemory = {
  filter: null,
  visibleCount: PAGE_SIZE,
  justAddedId: null,
}

/**
 * A thought written on its own page must be visible when the stream comes
 * back, so reset the filter and pagination.
 */
export function rememberNewIdea(id: string): void {
  streamMemory.justAddedId = id
  streamMemory.filter = null
  streamMemory.visibleCount = PAGE_SIZE
}

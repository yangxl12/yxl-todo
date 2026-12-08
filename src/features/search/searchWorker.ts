import { createSearchIndex, type SearchRequest, type SearchResponse } from './searchIndex'

let search: ReturnType<typeof createSearchIndex> | undefined
self.addEventListener('message', (event: MessageEvent<SearchRequest>) => {
  const request = event.data
  if ('source' in request) {
    search = createSearchIndex(request.source)
  } else if (search) {
    const response: SearchResponse = { id: request.id, page: search(request.query, request.limits) }
    self.postMessage(response)
  }
})

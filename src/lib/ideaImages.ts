import type { Idea } from './types'

// Nine Base64 images take at most 4.5 MiB of the 5 MiB trash budget.
export const MAX_IDEA_IMAGES = 9
export const MAX_IMAGE_BYTES = 384 * 1024
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
const prefixes = IMAGE_TYPES.map(type => `data:${type};base64,`)

export function isIdeaImage(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const prefix = prefixes.find(item => value.startsWith(item))
  if (!prefix) return false
  const length = value.length - prefix.length
  return length > 0 && length % 4 === 0 && length <= MAX_IMAGE_BYTES / 3 * 4
}

export function ideaLabel(idea: Idea): string {
  if (idea.drawing?.length && !idea.text.trim()) return '手绘念头'
  return idea.images?.length && !idea.text.trim() ? `图片念头 · ${idea.images.length} 张` : idea.text
}

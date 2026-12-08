import type { FireCard } from '../../lib/types'
import { FIRE_ITEMS, FIRE_THEMES, type FireItem } from './fireContent'

export function getFireLibrary(cards: FireCard[], hiddenIds: string[]): FireItem[] {
  const hidden = new Set(hiddenIds)
  const custom = cards.map((card): FireItem => {
    const theme = FIRE_THEMES.find((value) => value === card.theme) ?? FIRE_THEMES[0]
    if (card.kind === 'method') return { ...card, theme }
    return { ...card, theme, title: card.body.slice(0, 16) }
  })
  return [...custom, ...FIRE_ITEMS].filter((item) => !hidden.has(item.id))
}

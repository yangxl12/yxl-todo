import { IconButton } from '../../components/Button'
import { CopyButton } from '../../components/CopyButton'
import { Icon } from '../../components/Icon'
import { useApp } from '../../lib/store'
import type { FireChatSource } from '../../lib/types'
import { cx } from '../../lib/utils'
import { snapshotFireCard } from './fireChatSource'
import type { FireItem } from './fireContent'

function useFavorite(itemId: string) {
  const { data, dispatch } = useApp()
  const favorite = data.favorites.includes(itemId)
  const toggle = () => dispatch({ type: 'favorite/toggle', id: itemId })
  return { favorite, toggle }
}

function FavoriteButton({ itemId, label = '收藏' }: { itemId: string; label?: string }) {
  const { favorite, toggle } = useFavorite(itemId)
  return (
    <button
      type="button"
      className={cx('save-button', favorite && 'is-saved')}
      onClick={toggle}
      aria-pressed={favorite}
      aria-label={favorite ? '取消收藏' : label}
      title={favorite ? '取消收藏' : label}
    >
      <Icon name="bookmark" size={18} filled={favorite} />
    </button>
  )
}

/* The clipboard copy keeps the card's own wording: a quote keeps its
   attribution, a method keeps the one action it asks for. */
function emberText(item: FireItem): string {
  if (item.kind === 'quote') {
    const byline = [item.attribution, item.source].filter(Boolean).join(' ')
    return byline ? `${item.body}\n\n—— ${byline}` : item.body
  }
  const steps = item.steps?.map((step, index) => `${index + 1}. ${step}`).join('\n')
  return [
    item.title,
    item.summary,
    steps ? `怎么做\n${steps}` : '',
    item.practice ? `${steps ? '试一试\n' : '现在就做：'}${item.practice}` : '',
  ]
    .filter((part) => part.trim())
    .join('\n\n')
}

export interface FireActions {
  onDelete: (item: FireItem) => void
  onChat: (source: FireChatSource) => void
}

export function CardActions({ item, onDelete, onChat, featured }: FireActions & { item: FireItem; featured?: boolean }) {
  const name = (item.kind === 'method' ? item.title : item.body).slice(0, 20)
  const subject = item.kind === 'method' ? '这个方法' : '这句燃句'
  return (
    <>
      <FavoriteButton itemId={item.id} label={featured ? `收藏${subject}` : '收藏'} />
      <CopyButton key={item.id} text={emberText(item)} label={featured ? `复制${subject}` : '复制卡片'} />
      <IconButton
        className="fire-ai-button"
        icon="ai"
        size={18}
        label={`AI 解读「${name}」`}
        title="用 AI 解读这张卡"
        onClick={() => onChat(snapshotFireCard(item))}
      />
      <IconButton
        className="delete-button"
        icon="trash"
        size={17}
        label={`删除「${name}」`}
        title="删除这张卡"
        onClick={() => onDelete(item)}
      />
    </>
  )
}

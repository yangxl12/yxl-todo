import type { FireChatSource } from '../../lib/types'
import type { FireItem } from './fireContent'

export function snapshotFireCard(item: FireItem): FireChatSource {
  const details = item.kind === 'method' ? [
    item.title,
    item.summary,
    item.steps?.map((step, index) => `${index + 1}. ${step}`).join('\n'),
    item.practice && `练习：${item.practice}`,
    item.evidence && `依据：${item.evidence}`,
    item.citation && `参考文献：${item.citation}`,
  ] : [
    item.excerpt && item.title,
    item.body,
    item.excerpt && `原文摘录：${item.excerpt}`,
    item.attribution && `作者：${item.attribution}`,
    item.source && `出处：${item.source}`,
    item.translated && '中文译文',
    item.note && `卡片解读：${item.note}`,
    item.practice && `练习：${item.practice}`,
  ]
  return {
    title: item.kind === 'method' || item.excerpt ? item.title : item.body,
    content: [
      `${item.kind === 'method' ? '科学方法' : '燃句'} · ${item.theme}`,
      ...details,
      item.sourceUrl && `来源链接：${item.sourceUrl}`,
    ].filter(Boolean).join('\n\n'),
  }
}

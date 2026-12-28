import { HighlightStyle, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { CrepeBuilder } from '@milkdown/crepe/builder'
import { codeMirror } from '@milkdown/crepe/feature/code-mirror'
import { cursor } from '@milkdown/crepe/feature/cursor'
import { imageBlock } from '@milkdown/crepe/feature/image-block'
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip'
import { listItem } from '@milkdown/crepe/feature/list-item'
import { placeholder } from '@milkdown/crepe/feature/placeholder'
import { table } from '@milkdown/crepe/feature/table'
import { toolbar } from '@milkdown/crepe/feature/toolbar'
import { editorViewOptionsCtx, parserCtx, serializerCtx } from '@milkdown/kit/core'
import { listenerConfigCtx } from '@milkdown/kit/plugin/listener'
import { hardbreakAttr, hardbreakSchema, remarkCjkFriendlyPlugin } from '@milkdown/kit/preset/commonmark'
import { InputRule } from '@milkdown/kit/prose/inputrules'
import { Selection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import type { Parser, Serializer } from '@milkdown/kit/transformer'
import { $inputRule } from '@milkdown/kit/utils'
import { markdownInput } from './ideaMarkdownInput'
import { prepareIdeaImage } from './prepareIdeaImage'
import '../../styles/idea-editor-vendor.css'

const languages = [
  LanguageDescription.of({ name: 'JavaScript', alias: ['js', 'jsx', 'mjs'], load: async () => (await import('@codemirror/lang-javascript')).javascript({ jsx: true }) }),
  LanguageDescription.of({ name: 'TypeScript', alias: ['ts', 'tsx'], load: async () => (await import('@codemirror/lang-javascript')).javascript({ typescript: true, jsx: true }) }),
  LanguageDescription.of({ name: 'JSON', load: async () => (await import('@codemirror/lang-json')).json() }),
  LanguageDescription.of({ name: 'CSS', load: async () => (await import('@codemirror/lang-css')).css() }),
  LanguageDescription.of({ name: 'Python', alias: ['py'], load: async () => (await import('@codemirror/lang-python')).python() }),
]

const codeColors = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword], color: 'var(--accent-text)' },
  { tag: [tags.string, tags.regexp], color: 'var(--moss)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--ember-text)' },
  { tag: tags.comment, color: 'var(--ink-faint)', fontStyle: 'italic' },
]))

const linkAndImageInput = $inputRule((ctx) => new InputRule(
  /!?\[(?:\\.|[^\]\\])*\]\((?:\\.|[^\\()]|\([^()]*\))*\)$/,
  (state, match, start, end) => {
    const token = match[0]
    const parse = ctx.get(parserCtx)
    const before = state.doc.resolve(start)
    const prefix = before.parent.textBetween(0, before.parentOffset)
    if (/(?:^|[^\\])(?:\\\\)*\\$/.test(prefix)) return null

    // A picture on its own gets a block with a caption. Inside prose it is inline.
    if (token.startsWith('!') && !prefix && end === before.end()) {
      const image = parse(token)?.firstChild
      if (image?.type.name === 'image-block' && before.depth === 1) {
        return state.tr.replaceWith(before.before(), before.after(), image)
      }
    }
    const inline = parse(`x ${token}`)?.firstChild
    if (!inline || inline.type.name !== 'paragraph' || inline.childCount < 2) return null
    const content = inline.content.cut(2)
    return state.tr.replaceWith(start, end, content)
  },
  { inCodeMark: false },
))

function finishMarkdownBlock(view: EditorView, event: KeyboardEvent, parse: Parser, serialize: Serializer): boolean {
  if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey ||
      event.isComposing || view.composing) return false
  const { doc, selection, tr } = view.state
  const { $from } = selection
  if (!selection.empty || $from.depth !== 1 || $from.parent.type.name !== 'paragraph' ||
      $from.parentOffset !== $from.parent.content.size) return false

  const line = $from.parent.textContent
  if (/^(?:`{3,}|~{3,})(?:\s*[\w.+#-]+)?\s*$/.test(line)) {
    const code = parse(line)?.firstChild
    if (code?.type.name !== 'code_block') return false
    const start = $from.before()
    const next = tr.replaceWith(start, $from.after(), code)
    next.setSelection(Selection.near(next.doc.resolve(start + 1)))
    view.dispatch(next.scrollIntoView())
    return true
  }

  const header = doc.maybeChild($from.index(0) - 1)
  if (!/^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(line) ||
      header?.type.name !== 'paragraph' || !header.textContent.includes('|')) return false
  // A pipe at the start of a paragraph is escaped by the serializer.
  const headerMarkdown = serialize(doc.type.create(null, header)).trimEnd().replace(/^\\\|/, '|')
  const tableNode = parse(`${headerMarkdown}\n${line}\n| |`)?.firstChild
  if (tableNode?.type.name !== 'table' || !tableNode.firstChild) return false
  const start = $from.before() - header.nodeSize
  const next = tr.replaceWith(start, $from.after(), tableNode)
  next.setSelection(Selection.near(next.doc.resolve(start + 1 + tableNode.firstChild.nodeSize), 1))
  view.dispatch(next.scrollIntoView())
  return true
}

export function createIdeaEditor(root: HTMLElement, markdown: string, hint: string, reportError: (message: string) => void) {
  const editor = new CrepeBuilder({ root, defaultValue: markdown, preserveSource: true })
    .addFeature(cursor)
    .addFeature(listItem)
    .addFeature(placeholder, { text: hint, mode: 'doc' })
    .addFeature(table)
    .addFeature(imageBlock, {
      onUpload: async file => {
        try {
          return await prepareIdeaImage(file)
        } catch (error) {
          reportError(error instanceof Error ? error.message : '图片添加失败，请重试。')
          return ''
        }
      },
      inlineUploadButton: '选择图片',
      blockUploadButton: '选择图片',
      inlineUploadPlaceholderText: '或粘贴图片地址',
      blockUploadPlaceholderText: '或粘贴图片地址',
      blockCaptionPlaceholderText: '图片说明',
    })
    .addFeature(codeMirror, {
      languages,
      theme: codeColors,
      copyText: '复制代码',
      searchPlaceholder: '搜索语言',
      noResultText: '没有匹配语言',
    })
    .addFeature(linkTooltip, { inputPlaceholder: '粘贴链接地址' })
    .addFeature(toolbar, {
      boldLabel: '加粗', italicLabel: '斜体', strikethroughLabel: '删除线', codeLabel: '行内代码', linkLabel: '链接',
    })

  editor.editor.config((ctx) => {
    ctx.set(listenerConfigCtx, { debounce: 0 })
    ctx.update(editorViewOptionsCtx, (options) => ({
      ...options,
      ...markdownInput(() => ctx.get(parserCtx)),
      handleKeyDown: (view, event) => finishMarkdownBlock(view, event, ctx.get(parserCtx), ctx.get(serializerCtx)),
      attributes: {
        class: 'prose',
        role: 'textbox',
        'aria-label': '念头正文',
        'aria-multiline': 'true',
        'aria-placeholder': hint,
        spellcheck: 'false',
      },
    }))
    // Existing notes use ordinary line breaks. Keep them visible and retain the
    // distinction between a soft line break and a Markdown hard line break.
    ctx.update(hardbreakSchema.key, (schema) => (inner) => ({
      ...schema(inner),
      parseDOM: [
        { tag: 'br[data-is-inline="true"]', attrs: { isInline: true } },
        ...schema(inner).parseDOM!,
      ],
      toDOM: (node) => ['br', inner.get(hardbreakAttr.key)(node)],
    }))
  }).use(remarkCjkFriendlyPlugin).use(linkAndImageInput)
  return editor
}

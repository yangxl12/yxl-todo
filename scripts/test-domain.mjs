import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
after(() => server.close())

const { createEmptyData, decodeLocalData } = await server.ssrLoadModule('/src/lib/dataFormat.ts')
const { createBackup, parseBackup } = await server.ssrLoadModule('/src/lib/backup.ts')
const { MAX_IDEA_IMAGES, MAX_IMAGE_BYTES } = await server.ssrLoadModule('/src/lib/ideaImages.ts')
const { moveToTrash, restoreFromTrash, reduceData } = await server.ssrLoadModule('/src/lib/operations.ts')
const { TRASH_LIMIT_BYTES, measureTrashEntry } = await server.ssrLoadModule('/src/lib/trash.ts')
const { polishText, checkDeepSeekKey } = await server.ssrLoadModule('/src/lib/deepseek.ts')
const { groupGoals, saveChecklist } = await server.ssrLoadModule('/src/features/goals/taskUtils.ts')
const { normalizeIdeaMarkdown } = await server.ssrLoadModule('/src/features/ideas/normalizeIdeaMarkdown.ts')
const { previewSource } = await server.ssrLoadModule('/src/features/ideas/ideaPreview.ts')
const { eraseBetween } = await server.ssrLoadModule('/src/features/ideas/drawing/geometry.ts')
const { parseDateKey, toDateKey } = await server.ssrLoadModule('/src/lib/date.ts')
const { tagCounts } = await server.ssrLoadModule('/src/lib/tags.ts')
const { archiveMonths, archiveSummary, calendarDays, shiftMonth } = await server.ssrLoadModule('/src/features/archive/archive.ts')
const { FIRE_ITEMS, getDailyFireIndex } = await server.ssrLoadModule('/src/features/fire/fireContent.ts')

const { createSearchIndex } = await server.ssrLoadModule('/src/features/search/searchIndex.ts')
const { matchMarks } = await server.ssrLoadModule('/src/features/search/searchText.ts')
const { EMPTY_FIRE_DRAFT, runFireAi } = await server.ssrLoadModule('/src/features/fire/fireAi.ts')

const idea = (id, text = '一则念头') => ({
  id, text, tags: ['标签'], pinned: false, pinnedAt: null, createdAt: 1, updatedAt: 1,
})
const task = (id) => ({
  id, title: '下一步', done: false, createdAt: 1, updatedAt: 1, completedAt: null,
  dueDate: '2026-11-28', priority: 'normal',
})
const goal = (id, tasks = [task('step')]) => ({
  id, title: '方向', why: '', domain: 'life', dueDate: '2026-11-28', createdAt: 1, updatedAt: 1, tasks,
})

test('念头还原转义的 Markdown 标记，保留引用内容、代码和普通反斜杠', () => {
  const literal = [
    '路径 C:\\_old\\_new 和公式 \\(x + y\\)，单个 \\* 星号',
    '`\\*\\*原文\\*\\*` 和 [链接](https://example.org/\\_a\\_b)',
    '```text\n\\## 标题\n\\- \\*\\*保持原样\\*\\*\n```',
    '    \\## 缩进代码',
  ].join('\n\n')
  const input = [
    '\\## 标题',
    '\\- \\*\\*文稿\\*\\*与\\*\\*笔记\\*\\*',
    '1\\. 函数 \\`f(x)\\`',
    '\\#\\#\\# 小标题',
    '\\> \\**重点\\**',
    '<br />',
    literal,
  ].join('\r\n\r\n')
  const expected = [
    '## 标题', '- **文稿**与**笔记**', '1. 函数 `f(x)`', '### 小标题',
    '> **重点**', '<br />', literal,
  ].join('\r\n\r\n')
  assert.equal(normalizeIdeaMarkdown(input), expected)
  assert.equal(normalizeIdeaMarkdown(expected), expected)
})

test('长篇卡片预览限制清单和单行长度，保留跨段引用与图片', () => {
  const list = '- [ ] 任务\r\n'.repeat(200)
  const preview = previewSource(list)
  assert.equal(preview, '- [ ] 任务\r\n'.repeat(12).trimEnd())
  const longLine = '字'.repeat(899) + '🌙' + '末尾'.repeat(500)
  assert.equal(previewSource(longLine), '字'.repeat(899))
  const reference = '[文献][1]\n\n' + list + '\n[1]: https://example.org'
  const image = '![图](data:image/png;base64,' + 'abcd'.repeat(300) + ')'
  for (const text of [reference, image, '## 短文\n\n正文']) assert.equal(previewSource(text), text)
  assert.ok(previewSource('\n'.repeat(1200) + list).startsWith('- [ ]'))
})

test('快速擦除跨过细线和粗点，保留顺序，未命中时沿用原列表', () => {
  const stroke = (x, y, width = 2) => ({ tool: 'pen', color: '#000000', width, points: [x, y, 1] })
  const first = stroke(15, 35)
  const last = stroke(60, 45)
  const line = { ...stroke(50, 0), points: [50, -30, 1, 50, 30, 1] }
  const strokes = [first, line, stroke(80, 13, 20), last]
  assert.equal(eraseBetween(strokes, { x: -50, y: 0 }, { x: -10, y: 0 }, 6), strokes)
  assert.deepEqual(eraseBetween(strokes, { x: 0, y: 0 }, { x: 100, y: 0 }, 6), [first, last])
  assert.equal(strokes.length, 4)
  assert.deepEqual(eraseBetween([first], { x: 15, y: 35 }, { x: 15, y: 35 }, 6), [])
})

test('归档按本地创建时间倒序分月，置顶和编辑不影响顺序，同一念头只计一次标签', () => {
  const midnight = new Date(2026, 0, 1).getTime()
  const notes = [
    { ...idea('old'), pinned: true, updatedAt: midnight + 500, createdAt: midnight - 1 },
    { ...idea('first'), createdAt: midnight, tags: ['生活', '标签', '生活'] },
    { ...idea('second'), createdAt: midnight + 1 },
  ]
  assert.deepEqual(archiveMonths(notes), [
    ['2026-01', [notes[2], notes[1]]],
    ['2025-12', [notes[0]]],
  ])
  assert.deepEqual(notes.map(note => note.id), ['old', 'first', 'second'])
  assert.deepEqual(tagCounts(notes), [['标签', 3], ['生活', 1]])
  assert.equal(archiveSummary('\n## 第一天\r\n第二行'), '第一天')
  assert.equal(archiveSummary('#灵感'), '#灵感')
  assert.deepEqual(archiveMonths([]), [])
})

test('月历从周一排到周日，兼容闰年、跨年和月末翻页', () => {
  const february = shiftMonth(new Date(2024, 0, 31), 1)
  assert.equal(toDateKey(february), '2024-02-01')
  const days = calendarDays(february).map(day => toDateKey(day))
  assert.equal(days[0], '2024-01-29')
  assert.equal(days[31], '2024-02-29')
  assert.equal(days.at(-1), '2024-03-03')
  assert.equal(calendarDays(new Date(2021, 1, 1)).length, 28)
  assert.equal(calendarDays(new Date(2026, 2, 1)).length, 42)
  assert.equal(toDateKey(shiftMonth(new Date(2026, 0, 31), -1)), '2025-12-01')
})

test('旧备份无需修复，新增的念头布局偏好可随备份往返', () => {
  const data = createEmptyData()
  for (const layout of [undefined, 'grid', 'list']) {
    if (layout) data.prefs.ideaLayout = layout
    const result = parseBackup(JSON.stringify(createBackup(data)))
    assert.deepEqual(result.changes, {})
    assert.deepEqual(result.data, data)
  }
  data.prefs.ideaLayout = 'invalid'
  assert.equal(parseBackup(JSON.stringify(data)).changes.preferences.repaired, 1)
})

test('目标卡片进度默认隐藏，兼容旧数据并随备份保留', () => {
  const data = createEmptyData()
  assert.equal(data.prefs.showGoalProgress, false)
  delete data.prefs.showGoalProgress
  assert.equal(decodeLocalData(data).prefs.showGoalProgress, false)
  assert.deepEqual(parseBackup(JSON.stringify(data)).changes, {})
  data.prefs.showGoalProgress = true
  assert.equal(parseBackup(JSON.stringify(createBackup(data))).data.prefs.showGoalProgress, true)
})

test('纯图片念头可备份、删除和恢复，九张满额图片能放进最近删除', () => {
  const image = 'data:image/webp;base64,' + 'A'.repeat(4 * Math.ceil(MAX_IMAGE_BYTES / 3))
  const note = { ...idea('photo', ''), images: Array(MAX_IDEA_IMAGES).fill(image) }
  const data = { ...createEmptyData(), ideas: [note] }
  const deleted = moveToTrash(data, { kind: 'idea', id: note.id }, 'deleted', 42)
  assert.equal(deleted.status, 'deleted')
  assert.ok(deleted.data.trash[0].size <= TRASH_LIMIT_BYTES)
  const backup = parseBackup(JSON.stringify(createBackup(deleted.data)))
  assert.deepEqual(backup.changes, {})
  const restored = restoreFromTrash(decodeLocalData(backup.data), 'deleted')
  assert.deepEqual(restored.data.ideas, [note])
  const invalid = { ...data, ideas: [{ ...note, text: '保留正文', images: [image, image + 'AAAA', 'https://example.org/img'] }] }
  assert.throws(() => decodeLocalData(invalid))
  const repaired = parseBackup(JSON.stringify(invalid))
  assert.equal(repaired.changes.ideas.repaired, 1)
  assert.deepEqual(repaired.data.ideas[0].images, [image])
})

test('手绘念头可单独保存、导入和恢复，损坏的笔画不会进入画布', () => {
  const stroke = { tool: 'pen', color: '#00b0ff', width: 7, points: [1, 2, .5, 30, 50, 1] }
  const sketch = { ...idea('sketch', ''), drawing: [stroke] }
  const data = { ...createEmptyData(), ideas: [sketch] }
  const deleted = moveToTrash(data, { kind: 'idea', id: sketch.id }, 'removed', 10)
  const backup = parseBackup(JSON.stringify(createBackup(deleted.data)))
  assert.deepEqual(backup.changes, {})
  assert.deepEqual(restoreFromTrash(decodeLocalData(backup.data), 'removed').data.ideas, [sketch])
  const invalid = { ...data, ideas: [{ ...sketch, drawing: [
    stroke, { ...stroke, width: -1 }, { ...stroke, points: [0, 1] }, { ...stroke, tool: 'unknown' },
    { ...stroke, points: [0, 0, 2] }, { ...stroke, color: 'not-a-color' },
  ] }] }
  assert.throws(() => decodeLocalData(invalid))
  const repaired = parseBackup(JSON.stringify(invalid))
  assert.equal(repaired.changes.ideas.repaired, 1)
  assert.deepEqual(repaired.data.ideas, [sketch])
})

test('多词搜索按标题前缀和命中词数排序，翻页保留同分顺序和分组总数', () => {
  const ideas = [
    idea('body', '手记\n秋天 河边'), idea('mixed', '秋天\n河边'),
    idea('title', '河边的秋天'), idea('first', '秋天 河边'), idea('second', '秋天 河边 随记'),
    idea('partial', '秋天'),
  ]
  const goals = [{ ...goal('walk', [{ ...task('step'), title: '河边' }]), title: '秋天' }]
  const search = createSearchIndex({ ideas, goals, fire: [], draft: null })
  const query = limit => search('秋天 河边', { ideas: limit, goals: limit, fire: limit })
  const page = query(2)
  assert.equal(page.ideas.total, 5)
  assert.deepEqual(page.ideas.results.map(item => item.target.id), ['first', 'second'])
  assert.deepEqual(page.goals.results.map(item => item.target.id), ['step'])
  assert.deepEqual(query(10).ideas.results.map(item => item.target.id), ['first', 'second', 'title', 'mixed', 'body'])
  assert.equal(search('找不到', { ideas: 2, goals: 2, fire: 2 }).ideas.total, 0)
})

test('搜索保留原始字符和高亮范围，裁剪长行时不拆开 emoji', () => {
  assert.deepEqual([...matchMarks('…Ａe\u0301!', ['a', 'é'])], [0, 1, 1, 1, 0])
  assert.deepEqual([...matchMarks('ﬀ与e\u0301', ['与'])], [0, 1, 0, 0])
  const text = '…'.repeat(120) + '🌙' + '星'.repeat(13) + 'ＭＯＯＮ' + '⭐'.repeat(100) + '🌱结尾'
  const search = createSearchIndex({ ideas: [idea('i', text)], goals: [], fire: [], draft: null })
  const [result] = search('moon', { ideas: 5, goals: 5, fire: 5 }).ideas.results
  assert.ok(result.title.startsWith('…🌙'))
  assert.ok(result.title.includes('ＭＯＯＮ'))
  assert.ok(result.title.isWellFormed())
})

test('聊天历史随备份往返，已删除或已更新的对话不会接收旧回复', () => {
  const data = createEmptyData()
  data.prefs.apiKey = 'local-only'
  const chat = {
    id: 'chat',
    source: { title: '专注', content: '本次要解读的火种内容' },
    messages: [{ id: 'question', role: 'user', content: '怎么实践？' }],
  }
  const next = reduceData(data, { type: 'chat/add', chat }, 1)
  const append = {
    type: 'chat/append', id: chat.id, after: 'question',
    message: { id: 'reply', role: 'assistant', content: '## 第一步\n\n试一个小动作。' },
  }
  const answered = reduceData(next, append, 2)
  assert.equal(reduceData(answered, append, 3), answered)
  const restored = parseBackup(JSON.stringify(createBackup(answered))).data
  assert.deepEqual(restored.chats, [{ ...chat, messages: [...chat.messages, append.message] }])
  assert.equal(restored.prefs.apiKey, '')
  const ideaChat = { ...chat, id: 'idea-chat', source: { kind: 'idea', content: '引用的念头' } }
  const withIdea = reduceData(answered, { type: 'chat/add', chat: ideaChat }, 4)
  assert.deepEqual(parseBackup(JSON.stringify(createBackup(withIdea))).data.chats, withIdea.chats)
  const cleared = reduceData(answered, { type: 'chat/remove', id: chat.id }, 4)
  assert.equal(reduceData(cleared, append, 5), cleared)
})

test('今日一焰轮遍火种，同时把方法分散在燃句之间', () => {
  const rotation = FIRE_ITEMS.map((_, day) => FIRE_ITEMS[getDailyFireIndex(day - 1)])
  assert.equal(new Set(rotation.map((item) => item.id)).size, FIRE_ITEMS.length)
  assert.equal(getDailyFireIndex(FIRE_ITEMS.length), getDailyFireIndex(0))

  const methods = rotation.flatMap((item, index) => item.kind === 'method' ? [index] : [])
  const nextCycle = methods[0] + rotation.length
  const gaps = methods.map((index, i) => (methods[i + 1] ?? nextCycle) - index)
  assert.ok(gaps.every((gap) => gap >= 2))
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1)
})

test('自添火种可加、删、藏，删卡不连坐收藏', () => {
  const empty = createEmptyData()
  const card = {
    id: 'f1', kind: 'method', theme: '专注', title: '先写下一步', summary: '省得回来重新想',
    practice: '离开前写一行', evidence: '', citation: '', createdAt: 5, updatedAt: 5,
  }
  const added = reduceData(empty, { type: 'fire/add', card }, 10)
  assert.deepEqual(added.fireCards.map((item) => item.id), ['f1'])
  assert.equal(reduceData(added, { type: 'fire/add', card }, 10), added)

  const hidden = reduceData(added, { type: 'fire/hide', id: 'method-if-then' }, 10)
  assert.deepEqual(hidden.fireHidden, ['method-if-then'])
  assert.deepEqual(reduceData(hidden, { type: 'fire/unhide', id: 'method-if-then' }, 10).fireHidden, [])
  assert.deepEqual(reduceData(hidden, { type: 'fire/restoreHidden' }, 10).fireHidden, [])

  const favorited = reduceData(added, { type: 'favorite/toggle', id: 'f1' }, 10)
  const removed = reduceData(favorited, { type: 'fire/remove', id: 'f1' }, 10)
  assert.deepEqual(removed.fireCards, [])
  // 收藏记录留着：撤回时同一张卡还能回到「我的收藏」。
  assert.deepEqual(removed.favorites, ['f1'])

  const decoded = decodeLocalData(favorited)
  assert.equal(decoded.fireCards.length, 1)
  assert.equal(decoded.fireCards[0].title, '先写下一步')
  assert.deepEqual(decoded.fireHidden, [])
})

test('备份里的坏火种卡被跳过，重复的移走记录只留一份', () => {
  const data = createEmptyData()
  data.fireCards = [
    {
      id: 'a', kind: 'method', theme: '专注', title: '好卡', summary: '', practice: '',
      evidence: '', citation: '', createdAt: 1, updatedAt: 1,
    },
    { id: 'b', kind: 'method', title: ' ' },
    { id: 'c', kind: 'quote' },
  ]
  data.fireHidden = ['x', 'x', 3]
  const parsed = parseBackup(JSON.stringify(createBackup(data)))
  assert.deepEqual(parsed.data.fireCards.map((card) => card.id), ['a'])
  assert.deepEqual(parsed.data.fireHidden, ['x'])
  assert.deepEqual(parsed.changes.fireCards, { dropped: 2 })
  assert.deepEqual(parsed.changes.fireHidden, { dropped: 2 })
})

test('v1 数据超过原正文、步骤、收藏、回收数量和文件大小限制时仍完整往返', () => {
  const data = createEmptyData()
  data.ideas = Array.from({ length: 72 }, (_, index) => idea(String(index), '火'.repeat(50000) + '\r\n尾'))
  data.goals = [goal('goal', Array.from({ length: 501 }, (_, index) => task(String(index))))]
  data.favorites = Array.from({ length: 501 }, (_, index) => 'fire-' + index)
  data.trash = Array.from({ length: 401 }, (_, index) => {
    const entry = { id: String(index), kind: 'idea', deletedAt: 2, size: 0, idea: idea('deleted-' + index) }
    entry.size = measureTrashEntry(entry)
    return entry
  })
  data.prefs.apiKey = 'private-key'
  assert.deepEqual(decodeLocalData(data), data)
  const text = JSON.stringify(createBackup(data))
  assert.ok(Buffer.byteLength(text) > 10 * 1024 * 1024)
  const result = parseBackup(text)
  assert.deepEqual(result.data, { ...data, prefs: { ...data.prefs, apiKey: '' } })
  assert.deepEqual(result.changes, {})
  assert.ok(!text.includes('private-key'))
})

test('兼容旧裸格式，预览修复真实无效字段并拒绝未知版本', () => {
  const legacy = parseBackup(JSON.stringify({ ideas: [{ id: 'i', text: '旧版' }], goals: [] }))
  assert.equal(legacy.data.ideas[0].text, '旧版')
  const { trash: _trash, ...firstRelease } = { ...createEmptyData(), ideas: [idea('first')] }
  assert.deepEqual(decodeLocalData(firstRelease), { ...firstRelease, trash: [] })
  const data = createEmptyData()
  data.ideas = [idea('same'), idea('same'), idea('bad', ' ')]
  data.goals = [goal('g', [{ ...task('x'), dueDate: '2026-02-30' }, null])]
  data.favorites = ['fire', 'fire', 12]
  data.trash = [null]
  const decoded = parseBackup(JSON.stringify({ app: 'shiyan', version: 1, data }))
  assert.deepEqual(decoded.changes, {
    ideas: { repaired: 1, dropped: 1 },
    tasks: { repaired: 1, dropped: 1 },
    favorites: { dropped: 2 },
    trash: { dropped: 1 },
  })
  assert.equal(decoded.data.goals[0].tasks[0].dueDate, null)
  assert.notEqual(decoded.data.ideas[0].id, decoded.data.ideas[1].id)
  assert.throws(() => decodeLocalData(data))
  assert.throws(() => parseBackup(JSON.stringify({ app: 'other', version: 1, data })), /标识/)
  assert.throws(() => parseBackup(JSON.stringify({ app: 'shiyan', version: 2, data })), /版本/)
  assert.throws(() => parseBackup(JSON.stringify({ ...data, version: 2 })), /版本/)
  assert.equal(parseDateKey('2026-02-29'), null)
  assert.ok(parseDateKey('2028-02-29'))
})

test('旧版 Pro 设置自动迁移，保留本地密钥与备份数据', () => {
  const data = createEmptyData()
  data.ideas = [idea('original')]
  data.prefs = { ...data.prefs, model: 'deepseek-v4-pro', theme: 'dark', apiKey: 'local-key' }
  const local = decodeLocalData(data)
  assert.deepEqual(local, { ...data, prefs: { ...data.prefs, model: 'deepseek-flash' } })
  const imported = parseBackup(JSON.stringify(createBackup(data)))
  assert.deepEqual(imported.data, { ...local, prefs: { ...local.prefs, apiKey: '' } })
  assert.deepEqual(imported.changes, {})
})

test('删除与恢复念头、目标和步骤，缺少父目标时保留步骤', () => {
  const state = { ...createEmptyData(), ideas: [idea('i')], goals: [goal('g')] }
  const removedIdea = moveToTrash(state, { kind: 'idea', id: 'i' }, 'r1', 10)
  assert.equal(removedIdea.status, 'deleted')
  assert.equal(removedIdea.data.ideas.length, 0)
  const removedTask = moveToTrash(removedIdea.data, { kind: 'task', goalId: 'g', id: 'step' }, 'r2', 11)
  const removedGoal = moveToTrash(removedTask.data, { kind: 'goal', id: 'g' }, 'r3', 12)
  const unavailable = restoreFromTrash(removedGoal.data, 'r2', 13)
  assert.equal(unavailable.status, 'parent-missing')
  assert.equal(unavailable.data, removedGoal.data)
  const restoredGoal = restoreFromTrash(removedGoal.data, 'r3', 14)
  const restoredStep = restoreFromTrash(restoredGoal.data, 'r2', 15)
  const restoredIdea = restoreFromTrash(restoredStep.data, 'r1', 16)
  assert.deepEqual(restoredIdea.data.ideas, state.ideas)
  assert.deepEqual(restoredIdea.data.goals[0].tasks, state.goals[0].tasks)
  assert.deepEqual(restoredIdea.data.trash, [])
  assert.equal(restoreFromTrash(restoredIdea.data, 'r1', 16).data, restoredIdea.data)
})

test('回收容量临界可撤回，超大的单条记录保留在原处', () => {
  const base = { id: 'r', kind: 'idea', deletedAt: 1, size: 0, idea: idea('small', 'X') }
  const atLimit = idea('small', 'X'.repeat(TRASH_LIMIT_BYTES - measureTrashEntry(base) - 4))
  const tooLarge = idea('big', 'X'.repeat(TRASH_LIMIT_BYTES))
  const state = { ...createEmptyData(), ideas: [atLimit, tooLarge], trash: [{ ...base, id: 'old', size: 100 }] }
  assert.equal(moveToTrash(state, { kind: 'idea', id: 'big' }, 'r2', 1).data, state)
  const result = moveToTrash(state, { kind: 'idea', id: 'small' }, 'r', 1)
  assert.equal(result.status, 'deleted')
  assert.equal(result.evicted, 1)
  assert.equal(restoreFromTrash(result.data, 'r', 2).status, 'restored')
})

test('过期撤回对同一毫秒内的新完成无效', () => {
  const state = { ...createEmptyData(), goals: [goal('g')] }
  const toggle = (data, completionId) => reduceData(data, { type: 'task/toggle', goalId: 'g', taskId: 'step', completionId }, 100)
  const undo = (data, completionId) => reduceData(data, { type: 'task/undoComplete', goalId: 'g', taskId: 'step', completionId }, 100)
  const first = toggle(state, 'first')
  const manual = toggle(first, 'manual')
  assert.equal(undo(manual, 'first'), manual)
  const last = toggle(manual, 'last')
  assert.equal(undo(last, 'first'), last)
  assert.equal(undo(last, 'last').goals[0].tasks[0].done, false)
  assert.equal(reduceData(state, { type: 'goal/update', id: 'g', patch: { title: '方向' } }, 100), state)
})

test('目标按完成状态分组', () => {
  const goals = [goal('g'), goal('done', [{ ...task('d'), done: true, completedAt: 2 }])]
  assert.deepEqual(groupGoals(goals, 'newest').completed.map((item) => item.id), ['done'])
})

test('勾选和撤回刷新进度与完成时间排序，原目标不受影响', () => {
  const active = goal('g')
  const done = goal('done', [{ ...task('d'), done: true, completedAt: 2 }])
  const initial = { ...createEmptyData(), goals: [active, done] }
  assert.deepEqual(groupGoals(initial.goals, 'progress').active, [active])
  const action = { type: 'task/toggle', goalId: 'g', taskId: 'step', completionId: 'c' }
  const next = reduceData(initial, action, 3)
  assert.deepEqual(groupGoals(next.goals, 'progress').completed.map(g => g.id), ['g', 'done'])
  assert.deepEqual(groupGoals(initial.goals, 'progress').completed, [done])
  const undone = reduceData(next, { ...action, type: 'task/undoComplete' }, 4)
  assert.deepEqual(groupGoals(undone.goals, 'progress').completed, [done])
})

test('旧备份保留分类和日期，按新建时间排序，搜索忽略旧字段', () => {
  const data = createEmptyData()
  data.goals = [goal('g'), { ...goal('new'), createdAt: 50, dueDate: null }]
  data.prefs.goalSort = 'due'
  const decoded = parseBackup(JSON.stringify(createBackup(data)))
  assert.deepEqual(decoded.changes, {})
  assert.deepEqual(decoded.data.goals, data.goals)
  assert.equal(decoded.data.prefs.goalSort, 'newest')
  assert.deepEqual(groupGoals(decoded.data.goals, decoded.data.prefs.goalSort).active.map(item => item.id), ['new', 'g'])
  const search = createSearchIndex({ ...decoded.data, fire: [], draft: null })
  for (const term of ['生活', '2026-11-28']) {
    assert.equal(search(term, { ideas: 5, goals: 5, fire: 5 }).goals.total, 0)
  }
})

test('保存清单保留优先级、完成记录和手动顺序，跳过空行，删除可以恢复', () => {
  const done = { ...task('a'), priority: 'high', done: true, completedAt: 7, completionId: 'previous' }
  const original = [done, task('b'), task('c'), task('d')]
  const state = { ...createEmptyData(), goals: [goal('g', original)] }
  const items = [original[2], { ...done, title: ' 修改 ' }, { id: 'e', title: '新增', done: true },
    { id: 'empty', title: '  ', done: false }]
  const tasks = saveChecklist(items, original, 20)
  assert.equal(tasks[0], original[2])
  assert.deepEqual(tasks[1], { ...done, title: '修改', updatedAt: 20 })
  assert.equal(tasks[2].dueDate, null)
  assert.equal(tasks[2].completedAt, 20)
  assert.ok(tasks[2].completionId)
  const action = { type: 'goal/update', id: 'g', patch: { title: '新目标' }, checklist: { tasks, trashId: 'save' } }
  const updated = reduceData(state, action, 20)
  assert.deepEqual(updated.goals[0].tasks.map(item => item.id), ['c', 'a', 'e'])
  assert.deepEqual(updated.trash.map(entry => entry.task.task.id), ['b', 'd'])
  assert.deepEqual(reduceData(state, JSON.parse(JSON.stringify(action)), 20), updated)
  const restored = restoreFromTrash(updated, updated.trash[0].id, 30)
  assert.deepEqual(restored.data.goals[0].tasks.at(-1), original[1])
  const unchecked = saveChecklist([{ ...done, done: false }], original, 32)[0]
  assert.equal(unchecked.completedAt, null)
  assert.equal(unchecked.completionId, null)
})

test('拖动排序换位置并留下权重，原地移动不再写入', () => {
  const empty = createEmptyData()
  const goals = [goal('a'), goal('b'), goal('c')].map((item, index) => ({ ...item, order: 3 - index }))
  const state = { ...empty, goals, prefs: { ...empty.prefs, goalSort: 'manual' } }
  const moved = reduceData(state, { type: 'goal/reorder', id: 'c', beforeId: 'a' }, 10)
  assert.deepEqual(moved.goals.map((item) => item.id), ['c', 'a', 'b'])
  assert.deepEqual(groupGoals(moved.goals, 'manual').active.map((item) => item.id), ['c', 'a', 'b'])
  assert.equal(reduceData(moved, { type: 'goal/reorder', id: 'c', beforeId: 'a' }, 10), moved)
  const toEnd = reduceData(moved, { type: 'goal/reorder', id: 'c', beforeId: null }, 10)
  assert.deepEqual(groupGoals(toEnd.goals, 'manual').active.map((item) => item.id), ['a', 'b', 'c'])
})

test('旧快照没有排序权重时按创建时间接上', () => {
  const empty = createEmptyData()
  const decoded = decodeLocalData({
    version: 1,
    ideas: [],
    favorites: [],
    trash: [],
    prefs: { ...empty.prefs, goalSort: 'manual' },
    goals: [{ id: 'g', title: '方向', why: '', domain: 'life', dueDate: null, createdAt: 42, updatedAt: 42, tasks: [] }],
  })
  // No weight stored: the goal keeps the newest-first slot it was created in.
  assert.equal(decoded.goals[0].order, undefined)
  assert.deepEqual(groupGoals(decoded.goals, 'manual').active.map((item) => item.id), ['g'])
})

const message = ': keep-alive\r\n\r\ndata: {"choices":\r\ndata: [{"delta":{"content":"《中文输出》"}}]}\r\n\n'
const end = (reason) => 'data: {"choices":[{"finish_reason":"' + reason + '"}]}\n\ndata: [DONE]\n\n'
const options = { apiKey: 'mock', mode: 'optimize', text: '原文', thinking: false }

test('优化保留段落，总结的预览与最终结果都只有一段', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  const content = '明早发报告。\r\n\n等待客户确认。'
  const requests = []
  globalThis.fetch = async (_url, { body }) => {
    requests.push(JSON.parse(body))
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n' + end('stop'))
  }
  assert.equal((await polishText(options)).text, content)
  let preview
  const summary = await polishText({ ...options, mode: 'summarize', onContent: text => { preview = text } })
  assert.equal(summary.text, '明早发报告。等待客户确认。')
  assert.equal(summary.text, preview)
  assert.match(requests[0].messages[0].content, /错别字.*语法.*冗余.*逻辑/)
  assert.match(requests[1].messages[0].content, /核心要点.*一段话/)
  assert.deepEqual(requests[1].messages[1], { role: 'user', content: options.text })
})

test('火种优化只预览当前类别的有效改动，截断的结果不可写回', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  const draft = { ...EMPTY_FIRE_DRAFT, kind: 'quote', body: '原句', attribution: '原作者', note: '原笔记' }
  const params = { apiKey: 'mock', mode: 'polish', draft, thinking: false, signal: new AbortController().signal }
  const content = JSON.stringify({ body: ' 新句 ', title: '不相关', attribution: '  ', note: '原笔记' })
  const response = 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n'
  globalThis.fetch = async () => new Response(response + end('length'))
  await assert.rejects(runFireAi(params), /截断/)
  globalThis.fetch = async () => new Response(response + end('stop'))
  assert.deepEqual((await runFireAi(params)).patch, { body: '新句' })
  assert.equal(draft.body, '原句')
})

test('AI 支持逐字节 UTF-8 分块，只有终止帧和 stop 同时出现才完整', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  for (const [events, expected] of [
    [message + end('stop'), 'complete'],
    [message + end('length'), 'truncated'],
    [message, 'truncated'],
    [message + 'data: [DONE]\n\n', 'truncated'],
    [message + end('stop').trimEnd(), 'truncated'],
    [message + 'data: broken\n\n' + end('stop'), 'truncated'],
  ]) {
    globalThis.fetch = async (_url, { body }) => {
      const request = JSON.parse(body)
      assert.equal(request.model, 'deepseek-flash')
      assert.deepEqual(request.messages[1], { role: 'user', content: options.text })
      return new Response(new ReadableStream({
        start(controller) {
          for (const byte of new TextEncoder().encode(events)) controller.enqueue(Uint8Array.of(byte))
          controller.close()
        },
      }))
    }
    const result = await polishText({ ...options, model: 'deepseek-v4-pro' })
    assert.equal(result.text, '《中文输出》')
    assert.equal(result.status, expected)
  }
})

test('空白、内容过滤与服务端错误无法产生完整稿件', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  for (const [events, kind] of [
    ['data: {"choices":[{"delta":{"content":" "}}]}\n\n' + end('stop'), 'empty'],
    [message + end('content_filter'), 'request'],
    [message + 'data: {"error":{"message":"upstream error"}}\n\n', 'server'],
  ]) {
    globalThis.fetch = async () => new Response(events)
    await assert.rejects(polishText(options), { kind })
  }
})

test('AI 超时和主动停止可区分', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  globalThis.fetch = async (_url, { signal }) => {
    signal.throwIfAborted()
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  }
  const controller = new AbortController()
  const stopped = polishText({ ...options, signal: controller.signal })
  controller.abort()
  assert.equal((await stopped).status, 'stopped')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const timedOut = polishText(options)
  t.mock.timers.tick(35000)
  await assert.rejects(timedOut, { kind: 'timeout' })
})

test('保活帧无法延长等待，正文到达后重新计时', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  let didReceiveContent
  const receivedContent = new Promise((resolve) => { didReceiveContent = resolve })
  let stream
  globalThis.fetch = async (_url, { signal }) => new Response(new ReadableStream({
    start(controller) {
      stream = controller
      signal.addEventListener('abort', () => controller.error(signal.reason), { once: true })
    },
  }))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stalled = polishText({ ...options, onContent: didReceiveContent })
  const failure = assert.rejects(stalled, { kind: 'timeout' })
  const encode = new TextEncoder()
  t.mock.timers.tick(30000)
  stream.enqueue(encode.encode(message))
  await receivedContent
  t.mock.timers.tick(30000)
  stream.enqueue(encode.encode(': keep-alive\n\n'))
  t.mock.timers.tick(4999)
  assert.doesNotThrow(() => stream.enqueue(encode.encode(': keep-alive\n\n')))
  t.mock.timers.tick(1)
  await failure
})

test('验证连接要求密钥可访问 Flash', async (t) => {
  const fallback = globalThis.fetch
  t.after(() => { globalThis.fetch = fallback })
  globalThis.fetch = async () => Response.json({ data: [{ id: 'deepseek-v4-pro' }] })
  await assert.rejects(checkDeepSeekKey('mock-key'), { kind: 'server' })
  globalThis.fetch = async () => Response.json({ data: [{ id: 'deepseek-flash' }] })
  assert.equal(typeof await checkDeepSeekKey('mock-key'), 'number')
})

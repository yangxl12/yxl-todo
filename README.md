# 拾焰 · 念行手记

> 把一闪而过的念，燃成做成的事。

拾焰是一款**本地优先**的个人记录工具，适用于手机和桌面浏览器。随手记下念头，把目标拆成可以勾选的任务，也可以收藏值得反复读的行动方法和句子。记录保存在当前设备，只有主动使用 AI 时，才会把相关内容发送给 DeepSeek。

## 界面一览

<p align="center">
  <img src="docs/screenshots/ideas-desktop.png" width="820" alt="桌面版首次打开念头页，纸飞机下方是新增念头按钮，湖面上有一艘小帆船" />
</p>

<p align="center">
  <img src="docs/screenshots/ideas-mobile.png" width="250" alt="手机上的念头卡片、置顶标记和标签" />
  <img src="docs/screenshots/ai-polish-mobile.png" width="250" alt="AI 润色面板，可优化内容、总结内容或带着念头跳转 AI 对话" />
  <img src="docs/screenshots/fire-dark-mobile.png" width="250" alt="深色主题下的科学方法和燃句卡片" />
</p>

<details>
<summary>查看桌面版目标和火种</summary>

<p align="center">
  <img src="docs/screenshots/goals-desktop.png" width="820" alt="目标页展示任务清单、完成进度和优先级" />
  <img src="docs/screenshots/fire-desktop.png" width="820" alt="火种页并排展示科学方法和燃句，下方按主题浏览全部卡片" />
</p>
</details>

## 能做什么

- **记下念头**。编辑器自动保存，支持 Markdown、标签、置顶和撤销。点击卡片上的标签就能筛选，宽屏下可以在双列卡片和单列列表间切换。
- **给念头画画**。点详情页底部的画笔打开全屏画布，可用钢笔、马克笔和荧光笔，点笔调颜色和粗细。双指移动或缩放画布，电脑端用滚轮缩放、按住空格拖动。用选择工具点选或框选笔画，再拖动、缩放或旋转。橡皮擦整笔擦除，清空画布也能撤销。
  - 每则念头有一张画布，可以只保存画作。返回时自动保存，点预览继续画。笔画随 JSON 备份保留，也可以从画板右上角导出 PNG。复制正文已移到念头详情的「更多念头操作」。
- **给念头配图**。新增或编辑时点工具栏的图片按钮，也可以粘贴或拖入图片。每则最多 9 张，可以只保存图片。点缩略图查看大图，在编辑页点图片右上角的叉号移除。配图保存在本机，随 JSON 备份一起导出，复制正文和 AI 润色时不会带上配图。
  - 一次选多张时，底部工具栏显示进度，缩略图按选择顺序逐张出现。处理时可以继续写，整批处理完后会一起保存。
  - 支持 JPG、PNG、WebP、GIF 和 AVIF。文件超过 384 KB 或长边超过 2200 像素时，浏览器会自动等比缩小或压缩到限制内。需要压缩的动图会保存为静态图。
- **回看念头**。点主导航的「归档」，按创建月份倒序查看所有念头，点摘要可打开原文。点「念头」或「归档」页搜索旁的日历图标，可翻月、选择带圆点的日期或按标签筛选。日期按设备的本地时间计算。再次点选同一天或同一标签即可取消筛选。
- **管理目标**。填好标题和说明，点「＋ 清单项」添加任务。按回车可连续添加，拖动左侧六个点或按 `Alt + ↑/↓` 调整顺序。点「保存」后，勾选状态和顺序会同步到目标卡片。
  - 点卡片上的任务可修改名称和优先级。全部勾完后，目标会归入「已达成」。长按目标卡片可拖动排序。
  - 目标卡片默认隐藏进度。在「设置 → 外观」中开启「显示目标卡片进度」，即可在标题下查看已完成的任务数和进度条。
- **查找记录**。点标题栏的搜索按钮，或按 `Ctrl + K`（Mac 上按 `⌘ + K`），查找念头、草稿、目标、任务和火种。最近编辑的念头可直接打开，搜索结果会标出匹配的文字。
- **翻阅火种**。左右滑动、点击翻页按钮，或在卡片获得焦点时按方向键。两叠卡会分别记住阅读位置。可以按主题筛选、只看收藏、查看方法依据和燃句释义，或让 AI 解读一张卡。
- **自己写火种**。新增时在科学方法和燃句之间切换，面板会分别保留两份草稿。AI 可以帮你理顺文字或补充研究线索。先预览建议，再决定是否应用和保存。AI 不联网，引用需要自行核实。
- **AI 润色**。点「优化内容」纠正错别字和语病、删去冗余、理清逻辑，或点「总结内容」把核心要点提炼成一段话。点「跳转 AI」可以带着原文自由提问，发送问题前不会请求 DeepSeek。
- **AI 对话**。从标题栏开始聊天，按关键词查找本机对话。回复支持 Markdown，也能直接存为念头。在同一页面内切换对话时，未发送的输入会保留到刷新前。
- **备份和恢复**。无需账号，支持导入和导出 JSON。删除念头、目标或任务后可以撤回，也能到设置的「最近删除」中恢复。隐藏的内置火种可在火种页「全部放回」。
- **外观与操作**。支持浅色、深色、跟随系统，以及减少动态效果与透明度的系统偏好。宽屏使用顶部导航，手机使用底部导航，常用操作靠近拇指。
- **离线使用**。安装 PWA 并完成缓存后，可离线查看和编辑。联网后可在设置里「检查更新」。运行 `npm run build:single` 还能生成自带资源的 `shiyan.html`，直接用浏览器打开。AI 功能需要联网。

## 为什么是本地优先

- 应用是纯静态站点，念头、目标、任务和对话记录保存在本机。
- DeepSeek API Key 保存在本设备的 IndexedDB 中，不会写入导出备份。
- AI 对话会把当前对话的消息和引用的念头或火种发送到 `api.deepseek.com`。优化、总结和火种编辑只发送当前选中的文字或卡片草稿。
- 对话会保留引用时的原文。之后编辑或删除念头不会更改对话中的副本。导出备份包含对话和引用内容，排除 API Key。导入备份会替换本机数据并保留本机 Key。
- 清除浏览器站点数据、卸载应用或更换设备都会丢失本地数据。请定期「设置 → 导出备份」。

## DeepSeek 接入

1. 在 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 创建 API Key。
2. 打开「拾焰 → 设置 → DeepSeek」，粘贴 Key 并保存。
3. 在新建或已保存的念头里点「AI 润色」，选择「优化内容」「总结内容」或「跳转 AI」。
4. 点击标题栏的 AI 图标开始聊天。也可以点击火种卡片上的 AI 图标直接发起解读。

已适配当前 DeepSeek API 的这些能力：

- 固定使用 DeepSeek V4.1 Flash（`deepseek-flash`），旧版模型设置自动迁移。
- 优化和总结支持深思、流式预览和复制。只有完整结果可以替换原文，替换后可撤回。
- 用量与上下文缓存：读取 `stream_options.include_usage` 的 usage，展示缓存命中与思考 token。
- 浏览器端直连：DeepSeek API 支持跨域请求；不经过任何中转服务器。**Key 会存在于当前站点下**，
  因此不要把这套页面与共享 Key 一起使用。

检测连接时调用只读的 `GET /models` 检查 Flash 是否可用，不会产生模型调用费用。页面不内置任何 Key，也不会上传 Key
到 GitHub 或备份文件。

参考文档：[思考模式](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/) ·
[Chat Completions](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion/) ·
[模型与价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)

## 本地开发

需要 Node.js 22+。

```bash
npm install
npm run dev
```

开发地址固定为 <http://localhost:7173>；端口被占用时直接报错，不会悄悄换端口。

生产构建与预览：

```bash
npm run build
npm run preview
```

生成一个可直接发到手机、双击打开的 **单文件 HTML**：

```bash
npm run build:single
```

产物为根目录的 `shiyan.html`，JS、CSS、字体和图标全部内嵌，不依赖服务器或
同目录文件。

手机上查看：

1. 把 `shiyan.html` 通过邮件、聊天工具或 AirDrop 发到手机；
2. 保存到「文件」后，用 Chrome / Safari 或支持 HTML 的文件查看器打开；
3. 部分聊天应用只会预览文本；若不能直接运行，请选择「用浏览器打开」。

单文件版不注册 service worker，因此不能「安装为 PWA」。数据是否能持久保存取决于手机浏览器
对 `file://` 页面的 IndexedDB / localStorage 限制；需要稳定的本地保存与离线安装时，请使用
GitHub Pages 部署后的版本。单文件版内的「导出备份」仍可用于保存内容。

检查类型：

```bash
npm run typecheck
```

## 部署到 GitHub Pages

部署配置已放在 `.github/workflows/deploy.yml`，会自动读取 Pages 的 `base_path`，因此项目页
（`https://用户名.github.io/仓库名/`）和自定义域名都能正常工作。

1. 在 GitHub 新建一个仓库（空仓库即可）。
2. 在仓库的 **Settings → Pages → Build and deployment** 中，把 **Source** 设为 **GitHub Actions**。
3. 把这个项目推到 `main` 分支：

   ```bash
   git init -b main
   git add .
   git commit -m "feat: 拾焰，本地优先的念行手记"
   git remote add origin https://github.com/你的用户名/你的仓库.git
   git push -u origin main
   ```

4. 等待 Actions 的 `Deploy 拾焰 to GitHub Pages` 工作流完成，部署地址会显示在 workflow 的
   deployment 环境与仓库 Pages 设置里。
5. 用手机浏览器打开地址，使用浏览器菜单中的「安装应用 / 添加到主屏幕」（iOS Safari 是
   「分享 → 添加到主屏幕」）。

> 静态站点无法在任何地方安全地替你隐藏 DeepSeek Key。拾焰采用「Key 只存在你自己的浏览器」
> 的个人使用方式，请不要把带有共享 Key 的页面公开给其他人使用。

## 项目结构

```
src/
  components/        通用按钮、弹层、图标、品牌、导航、Toast 等
  features/
    ideas/           念头、编辑器、AI 润色面板
    archive/         念头月度归档、日历与标签统计
    chat/            AI 对话、历史与 Markdown 回复
    goals/           目标、任务清单、进度与拖动排序
    fire/            科学方法、燃句、卡片轮播与草稿优化
    search/          本地搜索索引、结果摘要与关键词高亮
    settings/        设置、数据备份、安装
  lib/
    deepseek.ts      DeepSeek Chat Completions / SSE / thinking / usage
    dataFormat.ts    本地数据解码、旧格式兼容与导入修复
    backup.ts        备份格式与导出
    storage.ts       IndexedDB 修订提交与备用副本恢复
    editJournal.ts   刷新或中断后的待保存编辑恢复
    operations.ts    数据操作和撤回规则
    store.tsx        应用状态与保存队列
  styles/            主题变量、布局、组件、页面与响应式样式
```

## 回归检查

`npm test` 包含字号、行高、字重和明暗主题对比度检查。[中文排版说明](docs/typography/README.md) 中有调整前后的截图、实测行宽和浏览器检查范围。

```bash
npm run typecheck
npm test
MSYS2_ENV_CONV_EXCL=BASE_PATH BASE_PATH=/yxl-todo/ npm run build
npm run build:single
python -m pip install -r scripts/browser-requirements.txt
python -m playwright install chromium
npm run test:browser
```

浏览器检查会启动本地服务，验证子路径 PWA 的离线与更新流程，并直接从文件打开便携版。AI 检查使用模拟响应。

完成上述构建和 Playwright 安装后，可运行 `python scripts/measure-performance.py dist 3`。脚本在独立的 Chromium 浏览器环境中生成 3,000 则念头和 2,500 个任务，用 390 × 844 视口和 4 倍 CPU 降速模拟手机，逐轮输出结果和中位数。最后一个参数是运行次数。

首批卡片和首 30 张卡片从导航开始计时，搜索和切页从输入或点击开始计时，均以对应元素进入 DOM 为准。勾选任务到保存完成的时间包含 300 毫秒的自动保存等待。比较两个版本时，请在同一台机器上使用相同的构建方式和浏览器版本。

## 关于「火种」的科学内容

方法卡片尽量只写有公开研究支持、措辞可核对的内容，并把研究出处与 DOI / 来源链接放在卡片内。
心理学与行为科学的效应存在个体差异，这些内容是可试验的线索，不是成功保证。
外文引文为中文译文，已尽量贴近原意并标明「中文译文」。

用户自己添的卡片不经过编辑审核，出处由作者负责；「补依据」只整理已知线索，不联网检索，
不会为缺少依据的说法编造文献。

## License

个人项目，未指定开源许可证；如需公开发布请自行补充 License。

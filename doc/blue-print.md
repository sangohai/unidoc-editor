---
title: UniDoc Editor 系统架构蓝图 (V2.6.2 A/B/C 三层管线与多媒体速记完全体)
project: UniDoc Editor
current_snapshot: v2.6.2-multimedia-complete
architecture: Serverless Frontend-Only PWA (App Code Repo + Dedicated Notes Data Repo)
core_engine: 3-Tier Native Block Engine (Layer A Text Sanitizer -> Layer B Native Tags -> Layer C JS & LLM Controller)
state_management: Middleware Bus (connector.js)
sync_engine: Google Keep Style (IndexedDB Local-First + 10s Smart Heartbeat + 0-100% Fluid Progress Sync Pill)
media_engine: HTML5 Canvas Auto-Compression (<=2MB Freemium Cap) + External Image/Video Blocks (MP4/YouTube/Bilibili)
---

# 🧩 一、 系统全局架构与三层内核模型 (Single Source of Truth)

## 1. 核心三层解耦内核 (`editor.js`)
- **Layer A [基础层：文字预处理净水管道 (`TextFoundation`)]**：
  - 任何文字进入画布前，统一经由 `_sanitizePlainText()`、`_cleanBlockInnerHtml()` 与 `_isNodeEffectivelyEmpty()` 处理。
  - 自动剥离零宽隐形追踪字符 (`\u200B-\u200D\uFEFF`)、异常不换行空格 (`\u00A0` / `&nbsp;`)、首尾冗余 `<br>` 及无效幽灵空块，产出 100% 纯净的文字底座。
- **Layer B [表现层：原生 `<tags>` 双向叠加引擎 (`TagPresentation`)]**：
  - **块级内容标签 (L2 Blocks)**：
    - `<p>` (普通段落)、`<h1>~<h5>` (五级章节标题)、`<details><summary>` (原生折叠收纳块)、`<blockquote>` (引用灵感块)、`<ul>/<ol>` (列表块)、`<pre><code>` (纵向 `pre-wrap` 无损代码/Mermaid 结构块)。
    - **多媒体图片块**：`<figure data-image-tier="standard"><img src="..." data-src="..."><figcaption>图注</figcaption></figure>`（支持本地/手机相册上传 `<=2MB` 自动压缩 + 外部图片 URL 直链）。
    - **多媒体视频块**：`<figure data-media-type="video" data-video-url="..."><video|iframe ...><figcaption>视频笔记</figcaption></figure>`（智能识别 `.mp4/.webm` 原生直链及 YouTube / Bilibili / Vimeo 16:9 响应式内嵌播放器）。
  - **行内修饰标签 (L3 Inline Tags)**：
    - `<strong>`, `<em>`, `<code>`（支持再次点击自动剥离标签的双向 Toggle 开关）、`<a href="...">`。
    - `<mark>`（顶部工具栏全圆形 UI 荧光笔调色盘：5 色圆形预设 + 圆形自定义颜色拾取器 + 已选颜色圆形预览 + 一键清除高亮）。
- **Layer C [控制层：JS 交互调度与 LLM 块级输出 (`BlockController`)]**：
  - **移动端 Android 系统 `{剪切|复制}` 菜单防遮挡黑科技**：点击荧光笔瞬间调用 `lockSelectionAndDismissNativeMenu()`，将选区锁入 `_lockedMarkRange` 快照并主动释放原生水滴驱散 Android 系统悬浮框。
  - **底部正中 `[➕]` 展开式圆形快捷舱 (`#unidoc-fab-dock`)**：平时仅在屏幕底部正中悬浮 1 枚 `[➕]` 按钮（彻底避开段落右下角 `⠿` 拖拽锚点），点击后弹性展开 `[段落 Block]`、`[🖼️ 图片 Block]`、`[🎬 视频 Block]` 3 枚圆形子按钮。
  - **120FPS 块级拖拽物理引擎**：右下角专属 `⠿` 锚点、按住 0ms 凸起浓缩为 72px 名片、18px 指尖高敏连续换位、天地双锁防越界。
  - **面向 LLM 的单块提取接口**：`getActiveBlockPayload()` 一键提取任意块的 `{ blockId, tag, cleanText, rawHtml }`。

## 2. 首页速记建档流与全量实时同步 (`main.js` & `syncManager.js` & `fileTree.js`)
- **首页零门槛速记流**：刚打开应用在首页预留 Block 输入/粘贴内容后，顶栏胶囊变为 `📝 新草稿 · 点击保存`；点击胶囊保存时自动提取首行文字作为推荐文件名弹出命名与格式选择框 (`#newFileModal`)；若未保存直接点击左侧切换其他文档，自动弹出醒目的 `#unsavedDraftModal` 消息面板提醒命名保存。
- **新建文档 0 延迟上榜与跨端目录同步 (`fileTree.js`)**：本机新建文档通过 `upsertFileLocally()` 0ms 注入左侧列表并高亮（免疫 GitHub 目录索引延迟）；前台 10 秒智能心跳同时同步【当前文档内容】、【星标置顶状态】与【新建/删除文档目录树】。
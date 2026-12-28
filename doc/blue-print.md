---
title: UniDoc Editor 系统架构蓝图 (V2.9.0 RoD 插件化与多块批处理架构)
project: UniDoc Editor (Mainline LTS)
current_snapshot: v2.9.0-multi-block-ops
architecture: Serverless Frontend-Only PWA (App Code Repo + Dedicated Notes Data Repo + RoD Micro-Plugins)
core_engine: 3-Tier Native Block Engine (Layer A Text & Paste Sanitizer -> Layer B Native Tags -> Layer C JS & Batch Controller)
state_management: Middleware Bus (connector.js)
sync_engine: Google Keep Style (IndexedDB Local-First + 20s/60s Throttled Heartbeat + 0-100% Fluid Progress Sync Pill)
telemetry_engine: Passive Browser Runtime Diagnostics (PerformanceObserver + Error Breadcrumbs + LLM-Ready JSON)
media_engine: HTML5 Canvas Auto-Compression (<=2MB Freemium Cap) + External Image/Video Blocks
---

# 🧩 一、 系统全局架构与 RoD 插件化模型 (Single Source of Truth)

## 1. 核心三层解耦内核 (`editor.js`) + 双仓库分离
- **双仓库物理分离**：应用代码仓 (`unidoc-editor`, Public Pages) 与私人数据仓 (`unidoc-notes`, Private Vault) 彻底解耦。
- **Layer A [基础净水层]**：`_sanitizePlainText()`、`_cleanBlockInnerHtml()`、`_isNodeEffectivelyEmpty()` 及 `insertSanitizedHtmlBlocks()`（拦截右键复制的外部网页富文本，剥离脏属性但完整保留原生语义块结构）。
- **Layer B [表现层]**：坚持扁平化单层原生 Block 树（禁止块嵌套），涵盖 `<p>`, `<h1>~<h5>`, `<details>`, `<figure>` (图片/视频), `<blockquote>`, `<ul>/<ol>`, `<pre><code>` 以及行内 `<strong>`, `<em>`, `<code>`, `<mark>`, `<a>`。
- **Layer C [控制层]**：
  - 120FPS 右下角 `⠿` 物理拖拽与天地双锁、大块视口吸顶跟随胶囊、向下合并 0 回弹锁、移动端 Android 系统菜单防遮挡驱散机制；
  - 顶部单行 `< >` 横向滑动工具栏、底部正中 `[➕]` 展开式快捷舱；
  - **多块批处理引擎**：支持跨块全选后按 `Backspace`/`Delete` 一键清空，以及顶部 `[☑️ 多选块]` 模式（锁定键盘防误弹 + 底部 `#unidoc-batch-bar` 批量勾选删除）；
  - 面向 LLM 的单块载荷提取接口 `getActiveBlockPayload()`。

## 2. RoD 轻量独立插件生态（单插件 ~150 行，零源码污染原则）
1. **`syncManager.js` & `settingsManager.js` & `fileTree.js`**：IndexedDB 本地优先 + 20s/60s 节能错峰心跳 + 409 块级时间戳合并 + 左侧新建 0 延迟上榜与底部 `2px` 跨端修改次数热度条 (`docEditCounts`)。
2. **`linkEnhancer.js`（智能 Web 链接 + 跨文章内联 Hook 双向往返插件）**：自动识别外部 `http(s)://`（淡蓝底色）与内部 `unidoc://文件名#块ID`（紫罗兰色 `⚓` 胶囊）；支持点击唤出伴随胶囊、跨文章金色闪烁瞬移，以及左下角 `#btn-hook-back` 历史栈一键退回原段落。
3. **`codeEnhancer.js`（全能代码块与沙盒预览插件）**：独立 `<pre>` 微型代码编辑窗口（`Tab` 4 空格缩进、粘贴自动嗅探独立成块），右上角极简 `☰` 汉堡菜单收纳 `highlight.js` 着色、复制及 **HTML / SVG / JSON / Mermaid** 一键沙盒预览。
4. **`telemetryManager.js`（低能耗 Browser Runtime 遥测诊断插件）**：依托 `PerformanceObserver` 与被动错误钩子零侵入统计延迟与异常面包屑，一键导出 LLM-Ready 脱敏 JSON。
5. **`pixelRunner.js` & `pixelSnow.js`（空白首页零耗电彩蛋插件）**：原创 `UniBot` 跳 Bug 小游戏与季节限定像素雪花/🎄/🎁/🧀 点击爆裂特效，点击首个 Block 进入编辑态即刻自动休眠。
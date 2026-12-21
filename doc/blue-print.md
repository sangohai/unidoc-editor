---
title: UniDoc Editor 系统架构蓝图 (V2.8.2 RoD 插件化双链与全能代码沙盒架构)
project: UniDoc Editor
current_snapshot: v2.8.2-rod-plugins-hook
architecture: Serverless Frontend-Only PWA (App Code Repo + Dedicated Notes Data Repo + RoD Micro-Plugins)
core_engine: 3-Tier Native Block Engine (Layer A Text Sanitizer -> Layer B Native Tags -> Layer C JS & LLM Controller)
state_management: Middleware Bus (connector.js)
sync_engine: Google Keep Style (IndexedDB Local-First + 20s/60s Throttled Heartbeat + 0-100% Fluid Progress Sync Pill)
telemetry_engine: Passive Browser Runtime Diagnostics (PerformanceObserver + Error Breadcrumbs + LLM-Ready JSON)
media_engine: HTML5 Canvas Auto-Compression (<=2MB Freemium Cap) + External Image/Video Blocks
---

# 🧩 一、 系统全局架构与 RoD 插件化模型 (Single Source of Truth)

## 1. 核心三层解耦内核 (`editor.js`) + 双仓库分离
- **双仓库物理分离**：应用代码仓 (`unidoc-editor`, Public Pages) 与私人数据仓 (`unidoc-notes`, Private Vault) 彻底解耦。
- **Layer A [基础层]**：`_sanitizePlainText()`、`_cleanBlockInnerHtml()`、`_isNodeEffectivelyEmpty()`，统一净化隐形字符与无效空块。
- **Layer B [表现层]**：严格坚持扁平化单层原生 Block 树（禁止块嵌套），涵盖 `<p>`, `<h1>~<h5>`, `<details>`, `<figure>` (图片/视频), `<blockquote>`, `<ul>/<ol>`, `<pre><code>` 以及行内 `<strong>`, `<em>`, `<code>`, `<mark>`, `<a>`。
- **Layer C [控制层]**：120FPS 右下角 `⠿` 物理拖拽与天地双锁、大块视口吸顶跟随胶囊、向下合并 0 回弹锁、移动端 Android 系统菜单防遮挡驱散机制、底部正中 `[➕]` 展开式快捷舱、以及 `getActiveBlockPayload()` 单块 LLM 提取接口。

## 2. RoD 轻量独立插件生态（零源码污染原则）
所有新增增强功能均严格拆分为 **~150 行左右的独立运行态插件**，不污染保存至 GitHub 的纯净文档源码：
1. **`linkEnhancer.js`（智能 Web 链接 + 跨文章内联 Hook 瞬移插件）**：
   - 自动识别外部 `http(s)://`（淡蓝圆角底色）与内部 `unidoc://文件名#块ID`（专属紫罗兰色 `⚓` 胶囊）。
   - 支持点击唤出伴随胶囊 (`[点击访问 / 瞬移前往]`、`[复制链接]`、`[实时修改]`)，阅读器与 `Ctrl+点击` 直接跳转。
   - 配合跟随菜单 `[⚓ 复制块 Hook]` 与 `window.navigateToUniDocHook()`，实现跨文章秒速切换、平滑滚动至目标块并触发 2 次金色光晕闪烁定位。
2. **`codeEnhancer.js`（全能代码块识别高亮 + 特定代码沙盒预览插件）**：
   - 独立微型代码编辑窗口 (`<pre>` 范围锁定、翡翠绿左边界、`max-height: 460px` 内部滚动、支持 `Tab` 键 4 空格缩进)。
   - 支持顶部工具栏 `[</> 插入代码]` 及 `clipboardManager.js` 多行代码/JSON/Mermaid 粘贴自动嗅探独立成块。
   - 右上角极简 `☰` 汉堡下拉菜单收纳：`highlight.js` 全语言自动着色阅读（双击切回编辑）、一键复制纯净代码，以及针对 **HTML / SVG / JSON / Mermaid** 的一键隔离沙盒/矢量图表预览（保存时自动剥离 `.code-enhancer-ui`）。
3. **`telemetryManager.js`（低能耗 Browser Runtime 遥测诊断插件）**：
   - 依托 `PerformanceObserver` 与 `onerror / unhandledrejection / console.error` 零侵入捕获网络延迟与报错面包屑，纯内存累加切后台落盘，一键导出 LLM-Ready 脱敏 JSON。
---
title: UniDoc Editor 系统架构蓝图 (V4.1.0 纯原生全屏双栏与双态加工工作台架构)
project: UniDoc Editor (Mainline LTS)
current_snapshot: v4.1.0-workbench-pro
architecture: Zero-UI-Framework Pure Native PWA (App Code Repo + Dedicated Notes Data Repo + /workbench/ RoD Micro-Plugin Suite)
ui_foundation: Pure Native CSS Variables + uiKit.js (HTML5 <dialog> + Top-Layer Popover + Unified Collapsible Drawer)
dual_track_editor: Part A (100% Pure-Text Paper Source) + Part B (/workbench/ Dual-Mode: Styling & Display <-> LLM Prompt Pipeline)
state_management: Middleware Bus (connector.js) + WbCore (workbench/wbCore.js)
sync_engine: Google Keep Style (IndexedDB Local-First + 20s/60s Throttled Heartbeat + 0-100% Fluid Progress Sync Pill)
media_engine: HTML5 Canvas Auto-Compression (<=2MB Freemium Cap) + External Image Support
---

# 🧩 一、 系统全局架构与纯原生 RoD 模型 (Single Source of Truth)

## 1. 零第三方 UI 框架底座 (`uiKit.js` + `style.css`) + 双仓库分离
- **双仓库物理分离**：应用代码仓 (`unidoc-editor`, Public Pages) 与私人数据仓 (`unidoc-notes`, Private Vault) 彻底解耦，正式笔记坚持 100% 明文存储（零单点损坏风险、零字典同步冲突）。
- **PC 与手机全统一隐藏式文章列表**：默认全部收纳至左上角 `[☰] UniDoc`，点选文章自动收起，将 **100% 屏幕宽度** 留给 A 源文本与 B 编辑容器；单行省略防折行、0 闪烁同步高亮。
- **零 Bootstrap / Popper.js**：原生 HTML5 `<dialog>` 弹窗 + `UIKit.togglePopover()` Top-Layer 浮层（仅监听宽度变化，免疫手机键盘弹起闪退）+ 现代纤细滚动条。

## 2. A/B 双轨彻底解耦模型（源文档永不损坏 + 专业双态加工台）
- **A 部分：极致纯净整纸源文档 (`editor.js` + `clipboardManager.js` + `toolbarManager.js`)**：
  - 统一 `<article id="unidoc-canvas" contenteditable="true">` 整纸模式，`Enter` / `Backspace` 100% 浏览器原生，无文字块模式；
  - 100% 无损纯文本自动清洗粘贴（`insertPlainTextSafe`，自动剥离隐形追踪码与外部脏样式，绝不丢字、绝不自动拆块）；
  - 极简工具栏：仅保留撤销/重做、通用字体/字号/行距、智能 `🧼 清除修饰`（兼容清理老文档残留背景色/加粗/斜体）、Emoji/特殊符号/自定义词库、剪贴板/清无用图，以及 `📥 收入容器` & `📦 编辑容器`。
- **B 部分：独立模块化双态编辑容器 (`workbench/` 目录 · 每模块 ~150~200 行)**：
  - **`workbench/wbCore.js`**：B 容器独立状态与持久化底座（本地 `localStorage` 缓存，不参与 GitHub 同步零冲突）、块编排、语义角色槽位 (`context / content / instruction / constraint / example`)、纯文本剥离清洗器与本地 Token 估算器。
  - **`workbench/wbPromptEngine.js`**：🤖 LLM Prompt 预处理与多模型编译器，内置 5 套清洗与重组模板（自由组装 / 文章精炼重组 / 跨文档要点提炼 / 双语精准翻译 / 批判性分析），一键剥离视觉修饰并按目标模型编译为 **Google Gemini (Markdown 层级)** / **Claude (语义 XML)** / **ChatGPT (结构化分段)** 精准 Prompt。
  - **`workbench/wbDrawer.js`**：PC 工具栏下方右侧分屏抽屉（8px 左边界自由拖拽调宽，绝不遮挡顶部工具栏） / 手机 100% 全屏面板（左上角纯 `←` 箭头返回）。顶部一键切换 **🎨 文本修饰与展示**（接管加粗/斜体/超链接/全圆形多色背景调色盘/双向分拆合并/上下移动/另存为正式文档）与 **🤖 LLM Prompt 预处理** 双模式。
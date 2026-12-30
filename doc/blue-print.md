---
title: UniDoc Editor 系统架构蓝图 (V4.0.0 纯原生零依赖双轨架构)
project: UniDoc Editor (Mainline LTS)
current_snapshot: v4.0.0-zero-deps
architecture: Zero-UI-Framework Pure Native PWA (App Code Repo + Dedicated Notes Data Repo + RoD Micro-Plugins)
ui_foundation: Pure Native CSS Variables + uiKit.js (HTML5 <dialog> + Top-Layer Popover + Native Mobile Drawer)
dual_track_editor: Part A (Unified Paper Pure-Text Editor) + Part B (Independent Split/Fullscreen Block Workbench)
state_management: Middleware Bus (connector.js)
sync_engine: Google Keep Style (IndexedDB Local-First + 20s/60s Throttled Heartbeat + 0-100% Fluid Progress Sync Pill)
media_engine: HTML5 Canvas Auto-Compression (<=2MB Freemium Cap) + External Image Support
---

# 🧩 一、 系统全局架构与纯原生 RoD 模型 (Single Source of Truth)

## 1. 零第三方 UI 框架底座 (`uiKit.js` + `style.css`) + 双仓库分离
- **双仓库物理分离**：应用代码仓 (`unidoc-editor`, Public Pages) 与私人数据仓 (`unidoc-notes`, Private Vault) 彻底解耦。
- **彻底告别 Bootstrap / Popper.js**：
  - 所有业务弹窗改用原生 HTML5 `<dialog>`（自带 Top-Layer 与 `Esc` 关闭）；
  - 所有工具栏浮层改用 `UIKit.togglePopover()` 物理挂入 `document.body` 顶层（仅在屏幕宽度变化时收起，彻底免疫横向滚动裁切与手机虚拟键盘弹起闪退）；
  - 原生 CSS 变量统一驱动 Light / Dark 主题、纤细圆角滚动条、单行溢出省略文件树及独立编辑器背景色（YIQ 亮度自动反色文字）。

## 2. A/B 双轨彻底解耦模型（保护源文档内容 100% 完整）
- **A 部分：纯净整纸主编辑区 (`editor.js` + `clipboardManager.js` + `toolbarManager.js`)**：
  - 统一 `<article id="unidoc-canvas" contenteditable="true">` 整纸模式（无文字块边框/卡片隔离），`Enter` / `Backspace` 100% 回归浏览器原生；
  - 100% 无损纯文本粘贴引擎 (`insertPlainTextSafe`)：仅剥离隐形零宽追踪字符，完整保留全部文字与换行，绝不自动拆块、绝不丢字；
  - 100% 向下兼容打开与保存 `unidoc-notes` 存量老笔记；
  - 极简顶部单行滑动工具栏：撤销/重做、字体/字号/行距、独立编辑器背景色、加粗/斜体、全圆形文字背景色高亮、清除格式、插入链接/图片/纯代码块、Emoji/特殊符号/自定义词库、剪贴板读取与粉碎、清除无用图片，以及 `📥 收入容器` & `📦 编辑容器` 联动入口。
- **B 部分：独立块级重组容器 (`workbenchDrawer.js`)**：
  - **PC 端**：位于顶部工具栏正下方的右侧分屏抽屉（绝不挤压遮挡顶部工具栏），支持 `8px` 左边界自由拖拽调宽并记忆宽度；
  - **手机端**：100% 顶层全屏面板，左上角纯 `←` 箭头返回 A 区；
  - **跨文章收集与本地持久化**：支持从多篇不同文章一键收入片段并标记来源，关闭面板/刷新页面自动保存在本地 `localStorage`（不参与 GitHub 同步，零冲突）；
  - **纯按钮驱动块编排**：支持 `P / H1~H5 / blockquote / pre` 格式切换、`↑/↓` 移动、**`↑拆 / ↓拆` 双向分拆**、**`↑合 / ↓合` 双向合并**、完整克隆版多色文字背景调色盘、增删块/勾选批量删/清空，以及 **`另存为`**（一键生成正式新文档写入 A 区并同步云端，绝不损坏任何原文档）。

## 3. 保留的 RoD 独立核心插件
1. **`syncManager.js` & `settingsManager.js` & `fileTree.js`**：IndexedDB 本地优先 + 节能错峰心跳 + 409 合并 + 跨端修改热度条 (`docEditCounts`)。
2. **`clipboardManager.js`**：纯文本无损粘贴 + HTML5 Canvas ≤2MB 图片压缩上传 + 剪贴板快照与粉碎。
3. **`exportManager.js`**：自包含本地文档 / HTML / 高清 PDF 导出。
4. **`charPicker.js` & `garbageCollector.js`**：Emoji/特殊符号盘 + 图床孤儿图片扫描清理。
# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖 (No Vite/No NPM)、A/B/C 三层纯净管线、RoD 独立微插件拆分（单插件 ~150 行防断流）、双仓库物理分离 (`unidoc-editor` 代码仓 + `unidoc-notes` 私人数据仓) 与数据驱动演进。

## 【当前版本号与阶段名称】
- **Version**: `v2.9.0-multi-block-ops`
- **Stage**: 完成右键复制外部富文本语义洗净即时成块、全选一键清空与多选 Block 批量选择性删除（准备进入新一轮长期真机实测与新对话交接）

## 【本轮 (v2.8.7 -> v2.9.0) 新增并锁死的核心特性】
1. **外部富文本语义洗净与即时成块引擎 (`editor.js` & `clipboardManager.js`)**：
   - 新增 `EditorManager.insertSanitizedHtmlBlocks(dirtyHtml)`：在 `clipboardManager.js` 拦截鼠标右键复制的外部网页/AI 富文本（`text/html`）时，彻底剥离所有脏 `style`/`class`/`id`/`<span>`/`<div>` 及隐形零宽字符，但 **100% 保留原生语义结构**（`<h1>~<h5>`, `<strong>`, `<em>`, `<ul>/<ol>`, `<blockquote>`, `<pre>`, `<a>`），粘贴瞬间即刻生成干净的原生 Block 块，无需等待保存重开。
2. **跨块全选一次过删除修复 (`editor.js`)**：
   - 修复 L1 容器 `<article>` 不可编辑导致全选所有块后按 `Backspace`/`Delete` 无反应的 Bug：侦测到跨多个 Block 或全画布选区时，确认后一次性清空所有被选中块并自动保留 1 个空 `<p>`，100% 支持 `Ctrl+Z` 撤销。
3. **多选 Block 批量选择性删除引擎 (`index.html` & `style.css` & `editor.js` & `connector.js` & `toolbarManager.js`)**：
   - 顶部工具栏新增 `[☑️ 多选块]` (`TOGGLE_MULTI_SELECT`) 按钮。
   - 开启多选模式 (`toggleMultiSelectMode`) 后：临时锁死块可编辑态防手机弹键盘，每个块左侧浮现圆形勾选框，点击任意块勾选/反选；底部正中浮现 `#unidoc-batch-bar` 批量操作悬浮条（支持 `[全选/取消全选]`、`[已选 N 块]`、`[🗑️ 删除选中]` 及 `[✖ 退出]`），切换文档自动退出多选态。

## 【全项目已竣工并永久锁死的文件清单 (V2.9.0)】
- [x] 核心底座：`index.html`, `style.css`, `main.js`, `editor.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.9.0-native`)
- [x] 同步与存储：`syncManager.js` (IndexedDB + 20s/60s 节能错峰心跳 + 409 块级合并), `settingsManager.js` (星标/词库/跨端修改热度 `docEditCounts`), `fileTree.js` (0延迟新建上榜 + 底部 2px 修改热度条)
- [x] RoD 独立微插件：`telemetryManager.js` (Runtime 诊断黑匣子 + LLM JSON), `linkEnhancer.js` (Web 链接 + `unidoc://` 跨文章 Hook 瞬移与返回栈), `codeEnhancer.js` (独立代码窗口 + `☰` 汉堡菜单着色/沙盒预览), `clipboardManager.js` (2MB Canvas 压缩 + 代码嗅探 + 富文本语义洗净), `exportManager.js` (自包含 HTML 与高清图文 PDF), `toolbarManager.js` (单行 `< >` 滑动工具栏 + 全圆形荧光笔), `charPicker.js`, `garbageCollector.js`, `pixelRunner.js` (UniBot 跳 Bug 彩蛋), `pixelSnow.js` (圣诞雪花/🎄/🎁/🧀 爆裂彩蛋)
- [x] 外部持久记忆库：`doc/blueprint.md`, `doc/dev-memory.md`, `doc/rod-sync-foundation.md`

## 【工程协作铁律（供新对话无缝继承）】
1. **不输出完整大文件**：对已锁死的大文件（如 `editor.js`, `main.js`, `style.css`）仅采用“外科手术式局部函数补丁”；新建独立微插件严格控制在 ~150 行以内。
2. **先分析对齐再动手**：遇到新需求或 Bug，先做底层可行性与架构分析，经用户确认后再分步输出代码（单次回复最多 1~2 个文件）。
3. **版本演进与记忆更新**：每完成一轮测试通过的功能，主动升级内部版本号并更新 `./doc/dev-memory.md` 与 `sw.js` 缓存号。
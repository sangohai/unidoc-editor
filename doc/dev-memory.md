# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖、A/B/C 三层纯净管线、RoD 独立微插件拆分（单插件 ~150 行防断流）、双仓库物理分离与数据驱动演进。

## 【当前版本号与阶段名称】
- **Version**: `v2.8.2-rod-plugins-hook`
- **Stage**: 完成 RoD 独立双插件（`linkEnhancer.js` + `codeEnhancer.js`）落地，实现智能 Web 链接、独立微型代码编辑窗口、多行代码粘贴自动嗅探及跨文章内联 Hook 瞬移定位（待全面实测反馈）

## 【本轮 (v2.7.1 -> v2.8.2) 新增并锁死的核心特性】
1. **智能 Web 链接增强插件 (`linkEnhancer.js`)**：
   - 自动识别粘贴/输入的 `http(s)://` 链接并赋予淡蓝半透明圆角底色，支持链接内实时修改同步 `href`。
   - 点击链接弹出伴随胶囊 `[点击访问 | 复制链接 | 修改]`，完全不污染 GitHub 源码。
2. **全能代码块识别、范围锁定与沙盒预览 (`codeEnhancer.js` & `clipboardManager.js` & `editor.js`)**：
   - **独立微型代码编辑窗口**：`<pre.unidoc-block>` 范围锁定（禁止块嵌套），新增顶部工具栏独立 `[</> 插入代码]` (`INSERT_CODE_BLOCK`) 按钮，内部支持 `Tab` 键 4 空格缩进与 `max-height: 460px` 内部滚动。
   - **粘贴自动嗅探 (`_looksLikeCodeSnippet`)**：新粘贴或剪切再粘贴的多行代码、Markdown 围栏、JSON、HTML/SVG、Mermaid 自动独立生成代码窗口块并识别语言。
   - **右上角极简 `☰` 汉堡收纳菜单**：修复 `<pre>` 的 `white-space: pre-wrap` 继承污染与 FontAwesome `<i>` 图标保护（`*:not(i)`），收纳 `highlight.js` 全语言着色、复制纯净代码及 **HTML / SVG / JSON / Mermaid** 一键沙盒预览；`getContent()` 自动剥离 `.code-enhancer-ui` 保持源码纯净。
3. **跨文章内联 Hook 瞬移跳转系统 (`linkEnhancer.js` & `editor.js` & `main.js`)**：
   - 段落跟随菜单新增 `[⚓ 复制块 Hook]` 按钮，生成 `unidoc://文件名#块ID` 内部协议链接。
   - 粘贴至任意文档自动美化为紫罗兰色 `⚓` 胶囊链接；点击 `[⚡ 瞬移前往]`（或在阅读器/`Ctrl+点击`）触发 `window.navigateToUniDocHook()`，秒切目标文档并调用 `EditorManager.scrollToBlockById()` 平滑滚动且触发 2 次金色光晕闪烁定位。

## 【全项目已竣工并锁死的文件清单】
- [x] `index.html`, `style.css`, `main.js`, `editor.js`, `syncManager.js`, `telemetryManager.js`, `linkEnhancer.js`, `codeEnhancer.js`, `settingsManager.js`, `fileTree.js`, `toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.8.2-native`)
- [x] `doc/blueprint.md`, `doc/dev-memory.md`, `doc/rod-sync-foundation.md`
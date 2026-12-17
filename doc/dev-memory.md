# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 本仓库 (`unidoc-editor`) 为长期持续打磨与稳定运行的主线产品，核心铁律为：**零构建依赖、A/B/C 三层纯净管线、双仓库物理分离、极致 PC/Android/iOS 创作体验与 0 数据丢失**。（与未来独立的“异步协同工作流分支”保持物理与记忆隔离，严禁混淆）。

## 【当前版本号与阶段名称】
- **Version**: `v2.6.3-lts-mainline`
- **Stage**: 长期维护与体验精雕阶段（新增一键全文字合并、跟随菜单大块视口吸顶跟随及向下合并 0 回弹锁）

## 【本轮 (v2.6.2 -> v2.6.3) 新增并锁死的核心特性】
1. **顶部工具栏一键合并所有文字块 (`connector.js` & `toolbarManager.js` & `editor.js`)**：
   - 新增总线指令 `MERGE_ALL_BLOCKS` 与工具栏按钮 (`fa-layer-group`)。
   - 实现 `EditorManager.mergeAllTextBlocks()`：解决复制粘贴多行文字被拆碎成多个 Block 的痛点，一键将所有文字类块 (`p`, `h1~h5`, `blockquote`, `ul`, `ol`) 合并为 1 个整体段落块，同时**安全保护**图片/视频 `<figure>`、折叠收纳 `<details>` 与代码块 `<pre>` 不受破坏，且 100% 支持 `Ctrl+Z` 撤销。
2. **跟随菜单大块滑动视口智能吸顶 (`_updatePillPosition` Viewport Clamping)**：
   - 升级跟随菜单定位算法：当激活的超大 Block 顶边滚出屏幕上方时，跟随菜单自动“吸顶”悬停于可视区顶部下方 `8px` 处随滑动跟手（且不超出当前块底边），彻底免去长段落反复往上翻找菜单的麻烦。
   - 保留移动端长按选字时自动下移避让 Android 系统菜单，且底部受限于可视区 `visibleMaxTop`（避开底部正中 `[➕]` 快捷按钮）。
3. **大段落向下合并 0 回弹滚动锁 (`_focusBlock` & `_executeMerge`)**：
   - 为 `_focusBlock()` 强制启用 `target.focus({ preventScroll: true })`。
   - 在 `_executeMerge()` 合并前后记录并双帧锁定 `this.container.scrollTop`，彻底根除长段落首次点击“向下合并”时浏览器强行将视口拉回块顶部的回弹跳动 Bug。

## 【全项目已竣工并锁死的文件清单】
- [x] `index.html`, `style.css`, `main.js`, `editor.js`, `syncManager.js`, `settingsManager.js`, `fileTree.js`, `toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.6.3-native`)
- [x] `doc/blueprint.md`, `doc/dev-memory.md`
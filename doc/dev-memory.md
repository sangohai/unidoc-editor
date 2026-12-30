# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖 (No Vite/No NPM)、**零第三方 UI 框架 (No Bootstrap/No Popper)**、纯原生 Web 标准 (`<dialog>` + Top-Layer Popover + CSS Variables)、A/B 双轨内容保护架构、RoD 独立微插件拆分（单插件 ~150 行红线）、双仓库物理分离 (`unidoc-editor` + `unidoc-notes`)。

## 【当前版本号与阶段名称】
- **Version**: `v4.0.0-zero-deps`
- **Stage**: 完成全面功能精简、彻底去 Bootstrap 纯原生重构、A 区整纸纯净写作与 B 区独立块级重组容器（PC 工具栏下方自由拖拽分屏 + 手机全屏）全流程真机验收。

## 【本轮 (v2.9.0 -> v4.0.0-zero-deps) 核心演进与锁死特性】
1. **彻底移除冗余插件与第三方 UI 库**：
   - 物理移除 `bootstrap.min.css`、`bootstrap.bundle.min.js`、`highlight.js` CDN，以及 `pixelRunner.js`、`pixelSnow.js`、`linkEnhancer.js`、`codeEnhancer.js`；暂缓搁置 `telemetryManager.js`（待主体长期稳定后按需接回）。
2. **全新纯原生 UI 底座 (`uiKit.js` & `style.css` & `toast.js`)**：
   - 用 ~135 行 `uiKit.js` 平替全部模态框 (`<dialog>`)、浮层面板 (`togglePopover` 物理挂入 `body` 顶层 + 仅监听宽度变化防手机键盘闪退) 与移动端侧滑目录。
   - 重写纯原生 `style.css`：极简纤细滚动条、左侧目录单行省略防折行、顶部工具栏独立「编辑器背景色」调色盘（5 护眼预设 + 自定义取色 + YIQ 智能文字反色）。
3. **A 部分回归纯净整纸写作 (`editor.js` & `clipboardManager.js` & `toolbarManager.js`)**：
   - 彻底根治“粘贴丢字”与“合并错乱”：取消外部富文本强洗与自动拆块，`insertPlainTextSafe` 100% 完整保留文字与换行；统一画布 `contenteditable="true"`，取消 A 区文字块模式，`Enter`/`Backspace` 100% 回归原生；修复手机端选区持久化与系统快捷菜单驱散。
4. **B 部分独立编辑容器 (`workbenchDrawer.js`)**：
   - PC 端位于顶部工具栏下方右侧分屏（不遮挡工具栏），支持左边界 8px 自由拖拽调宽；手机端直接全屏，顶部纯 `←` 箭头返回。
   - 支持跨文章 `收入容器`、本地缓存持久化（不同步 GitHub，正式文档 100% 同步）、纯按钮 `↑/↓` 移动、`↑拆/↓拆`、`↑合/↓合`、`P/H1~H5` 格式、完整文字背景色调色盘，以及 `另存为` 正式新文档。

## 【全项目已竣工并永久锁死的文件清单 (V4.0.0)】
- [x] 纯原生核心底座：`index.html`, `style.css`, `uiKit.js`, `toast.js`, `main.js`, `editor.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v4.0.0-zero-deps`)
- [x] 同步与存储：`syncManager.js`, `settingsManager.js`, `fileTree.js`, `token.js`, `modal.js`
- [x] RoD 独立微插件：`workbenchDrawer.js` (B编辑容器), `toolbarManager.js` (单行滑动工具栏 + 原生浮层), `clipboardManager.js` (无损纯文本粘贴 + 2MB Canvas 压缩), `exportManager.js` (本地/HTML/PDF导出), `charPicker.js`, `garbageCollector.js`
- [x] 外部持久记忆库：`doc/blueprint.md`, `doc/dev-memory.md`, `doc/rod-sync-foundation.md`

## 【工程协作铁律（供新对话无缝继承）】
1. **精准更新与版本标识**：改动文件顶部统一标注 `@version` 开发版本号，避免版本混淆；新建独立微插件尽量精简内聚、零源码污染。
2. **先分析对齐再动手**：遇到新需求或 Bug，先做底层可行性与架构分析，经用户确认后再分步输出代码（单次回复最多 1~2 个文件）。
3. **版本演进与记忆更新**：每完成一轮测试通过的功能，主动升级内部版本号并更新 `./doc/dev-memory.md` 与 `sw.js` 缓存号。
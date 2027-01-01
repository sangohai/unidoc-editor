# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖 (No Vite/No NPM)、零第三方 UI 框架 (No Bootstrap/No Popper)、纯原生 Web 标准 (`<dialog>` + Top-Layer Popover + CSS Variables)、A/B 双轨内容保护架构、`/workbench/` 独立 RoD 微插件群（单模块高内聚、零源码污染）、双仓库物理分离 (`unidoc-editor` + `unidoc-notes`)。

## 【当前版本号与阶段名称】
- **Version**: `v4.1.0-workbench-pro`
- **Stage**: 完成 PC/手机统一隐藏式目录（100% 屏幕解放）、A 区极致纯文本化、以及 `/workbench/` 独立双态编辑容器（🎨 文本修饰与展示 ↔ 🤖 LLM Prompt 预处理）全流程真机验收封板。

## 【本轮 (v4.0.0 -> v4.1.0-workbench-pro) 核心演进与锁死特性】
1. **100% 全屏空间解放与交互细节精修 (`index.html` & `style.css` & `main.js`)**：
   - PC 与手机端彻底统一：左侧文章列表收纳至左上角 `[☰] UniDoc`，移除 PC 侧边栏常驻宽度与拖拽条；修复左侧文章列表点击时的“先亮文字再亮整行” CSS 闪烁 Bug。
2. **A 区极致纯文本化 (`toolbarManager.js` & `editor.js`)**：
   - 移除 A 区所有文字修饰与编辑器背景色按钮，只保留通用字体/字号/行距与容器联动；保留智能选区 `🧼 清除修饰` 兼容清理老文档残留背景色/加粗/斜体。
3. **B 容器模块化拆分与双态升级 (`workbench/wbCore.js` & `wbPromptEngine.js` & `wbDrawer.js`)**：
   - 拆出独立 `workbench/` 插件目录，物理移除根目录旧版单文件 `workbenchDrawer.js`。
   - **🎨 文本修饰与展示模式**：全面接管加粗、斜体、超链接、全圆形多色背景调色盘、块格式与双向分拆/合并；彻底根治“段落开头空格填充背景色无法取消”的 Bug（全局相交扫描 + 空白残影清理 + 禁止纯空格上色 + 整块清除兜底）。
   - **🤖 LLM Prompt 预处理模式**：支持为每个块分配语义角色槽位，一键剥离所有修饰样式，套用 5 套清洗/重组模板，面向 **Gemini / Claude / ChatGPT** 编译输出高纯度 Prompt 并实时估算 Token 数与一键复制（已预留后续直连 Gemini API 及个人术语翻译库扩展位）。

## 【全项目已竣工并永久锁死的文件清单 (V4.1.0)】
- [x] 纯原生核心底座：`index.html`, `style.css`, `uiKit.js`, `toast.js`, `main.js`, `editor.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v4.1.0-workbench-pro`)
- [x] 同步与存储：`syncManager.js`, `settingsManager.js`, `fileTree.js`, `token.js`, `modal.js`
- [x] `/workbench/` 双态编辑容器插件群：`workbench/wbCore.js`, `workbench/wbPromptEngine.js`, `workbench/wbDrawer.js`
- [x] 其他 RoD 独立微插件：`toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `garbageCollector.js`
- [x] 外部持久记忆库：`doc/blueprint.md`, `doc/dev-memory.md`, `doc/rod-sync-foundation.md`

## 【工程协作铁律（供新对话无缝继承）】
1. **大版本完整输出，小修精准局部补丁**：大版本或较大改动按每次 1 个完整文件输出防断流；微调采用精准局部补丁；改动文件顶部统一标注 `@version` 开发版本号。
2. **先分析对齐再动手**：遇到新需求或 Bug，先做底层可行性与架构分析，经用户确认后再分步输出代码。
3. **版本演进与记忆更新**：每完成一轮测试通过的功能，主动升级内部版本号并更新 `./doc/dev-memory.md`、`./doc/blueprint.md` 与 `sw.js` 缓存号。
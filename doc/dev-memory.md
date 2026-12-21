# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖、A/B/C 三层纯净管线、RoD 独立微插件拆分、双仓库物理分离与数据驱动演进。

## 【当前版本号与阶段名称】
- **Version**: `v2.8.6-christmas-edition` (圣诞季特别版)
- **Stage**: 完成单行滑动工具栏、内联 Hook 双向往返历史栈、左侧 2px 文章访问热度进度条及首页圣诞限定像素雪花/UniBot 彩蛋双插件

## 【本轮 (v2.8.2 -> v2.8.6) 新增并锁死的核心特性】
1. **单行横向滑动工具栏 (`index.html` & `style.css` & `toolbarManager.js`)**：
   - 将 `#editor-toolbar-content` 升级为 `flex-nowrap overflow-x-auto no-scrollbar` 强制单行横向滑动，彻底释放移动端正文可视高度。
   - 两侧挂载动态 `<` `>` 智能提示箭头（`#toolbar-scroll-left` / `#toolbar-scroll-right`），根据滚动位置自动显隐并支持点击平滑滚动。
2. **内联 Hook 双向自由往返历史栈 (`main.js` & `index.html`)**：
   - 新增 `HookHistoryStack` 跳转历史栈：从 B 点点击 `⚓` Hook 瞬移到 A 点时，自动记住出发文章、精确段落 ID 与 `scrollTop`，并在编辑器左下角浮现紫罗兰色 `[↩️ 返回 原文章]` 胶囊 (`#btn-hook-back`)，无需在两篇文章重复互贴 Hook 即可一键精准退回原段落并金色闪烁定位。
3. **左侧文章列表底部 `2px` 访问热度进度条 (`fileTree.js` & `main.js` & `style.css`)**：
   - 纯本地 `localStorage` (`unidoc_doc_visits`) 零开销统计每篇文章被打开访问的次数，按相对最高访问量在每个 `.file-row` 底部渲染 `2px` 渐变热度条（蓝色高亮选中态自动反色为亮金色）。
4. **空白首页原创像素双彩蛋插件 (`pixelRunner.js` & `pixelSnow.js`)**：
   - **`pixelRunner.js` (UniBot 跳 Bug 摸鱼舱)**：100% 原创纯 Canvas 像素矩阵绘制（0 版权风险、0 外部素材），空白页支持空格/点击跳跃躲避红色 Bug 与 404 方块，记录本地最高分 (`HI`)。
   - **`pixelSnow.js` (圣诞限定像素雪花)**：空白首页稀疏飘落 24px~30px 复古像素雪花（限流 `<=14片` 极省电），点击雪花原地爆裂为 8 颗 `7x7` 方格像素碎屑消散。
   - **专注写作零打扰**：一旦点击第一个 Block 准备输入文字或打开任意文档，雪花与小游戏瞬间联动关闭休眠（0% CPU 消耗）。

## 【全项目已竣工并锁死的文件清单】
- [x] `index.html`, `style.css`, `main.js`, `editor.js`, `syncManager.js`, `telemetryManager.js`, `linkEnhancer.js`, `codeEnhancer.js`, `pixelRunner.js`, `pixelSnow.js`, `settingsManager.js`, `fileTree.js`, `toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.8.6-christmas`)
- [x] `doc/blueprint.md`, `doc/dev-memory.md`, `doc/rod-sync-foundation.md`
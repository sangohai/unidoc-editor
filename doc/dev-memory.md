# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【当前版本号与阶段名称】
- **Version**: `v2.6.2-multimedia-complete`
- **Stage**: 完成全圆形荧光笔 UI、首页速记自动建档与未保存提醒消息面板、底部正中 `[➕]` 展开式多媒体快捷舱（文字/图片/视频 Block）及新建文档左侧列表 0 延迟同步

## 【本轮 (v2.5.4 -> v2.6.2) 新增并锁死的核心特性】
1. **荧光笔调色盘全圆形 UI 统一 (`index.html` & `style.css` & `toolbarManager.js`)**：
   - 面板标题右侧新增“已选颜色”正圆形实时预览球 (`#mark-selected-preview-circle`)，工具栏按钮旁新增当前颜色小圆点 (`#toolbar-mark-current-dot`)。
   - 文字改为“自定义颜色”，原生方形 `<input type="color">` 封装于 `.mark-circle-color-input-wrap` 正圆形彩色容器中，实现全圆形视觉统一。
2. **首页预留 Block 速记建档流与防丢消息面板 (`main.js` & `index.html`)**：
   - 未打开文档时在首页输入/粘贴内容，顶栏进度条胶囊自动变为 `新草稿 · 点击保存`。
   - 点击保存自动唤起 `openNewFileModalWithDraft()`，智能截取首行前 15 字作为推荐文件名供用户命名并选择格式（`.md`/`.html`/`.json`/`.yaml`/`.txt`）一步建档。
   - 若用户未留意右上角胶囊而直接点击左侧切换其他文档，自动弹出 `#unsavedDraftModal` 消息面板提醒“立即为新文档命名并保存”或“放弃并切换”。
3. **屏幕底部正中 `[➕]` 展开式圆形快捷按钮组与图片/视频 Block (`index.html` & `style.css` & `editor.js` & `main.js`)**：
   - 快捷入口移至屏幕底部正中间 (`#unidoc-fab-dock`)，彻底消除与段落右下角 `⠿` 拖拽把手的重叠冲突；点击 `[➕]` 旋转 45° 并弹性展开 3 枚圆形子按钮：
     - **新建内容 Block**：调用 `EditorManager.appendNewContentBlock()`。
     - **新建图片 Block (`#insertImageModal`)**：支持“选择本地/手机相册图片上传 (<=2MB 压缩)”或“粘贴外部图片链接 (`insertExternalImageBlock`)”。
     - **新建视频 Block (`#insertVideoModal`)**：调用 `insertExternalVideoBlock()` 与 `_parseVideoEmbedInfo()`，原生支持 `.mp4/.webm` 视频流直链及 YouTube / Bilibili / Vimeo 16:9 响应式内嵌播放。
4. **新建文档左侧列表 0 延迟上榜与跨端目录同步 (`fileTree.js` & `main.js`)**：
   - 新增 `FileTree.upsertFileLocally(fileObj)` 与 `recentLocalCreations` 15 秒缓冲池，彻底解决 GitHub 目录 API 缓存延迟导致新建文档后左侧列表不显示的 Bug。
   - `syncPinsFromCloudSilently()` 升级为 `Promise.all` 同时校验云端星标与 `notes/` 目录文件指纹，实现多设备间新建/删除文档与星标的 10 秒心跳自动同步。

## 【全项目已竣工并锁死的文件清单】
- [x] `index.html`, `style.css`, `main.js`, `editor.js`, `syncManager.js`, `settingsManager.js`, `fileTree.js`, `toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.6.2-native`)
- [x] `doc/blueprint.md`, `doc/dev-memory.md`
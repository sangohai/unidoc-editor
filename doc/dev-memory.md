# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖、A/B/C 三层纯净管线、RoD 独立微插件拆分、双仓库物理分离与数据驱动演进。

## 【当前版本号与阶段名称】
- **Version**: `v2.8.7-christmas-edition` (圣诞季完全体)
- **Stage**: 升级跨端修改次数热力图进度条 (`docEditCounts`) 及圣诞限定像素掉落彩蛋（❄️/🎄/🎁/🧀 专属配色爆裂），进入长期真机实测

## 【本轮 (v2.8.6 -> v2.8.7) 新增并锁死的核心特性】
1. **跨设备文章修改次数热力图进度条 (`settingsManager.js` & `syncManager.js` & `fileTree.js`)**：
   - 将左侧列表底部 `2px` 热度条数据源从本地访问次数升级为**云端跨设备累计修改次数 (`docEditCounts`)**，搭车 `notes/.unidoc-settings.json` 同步（0 额外轮询消耗）。
   - 仅当文章在 PC 或任意手机上真正完成修改并成功写入 GitHub 云端时触发 `+1`（2 秒防抖同步，409 冲突时按 `Math.max` 取最大值无损合并多端计数），彻底剔除误触打开的虚高热度。
2. **圣诞季限定像素爆裂彩蛋增强 (`pixelSnow.js`)**：
   - 在空白首页稀疏飘落的像素雪花 (`❄`/`✦`) 中，随机穿插掉落 **🎄 圣诞树**、**🎁 礼物盒** 与 **🧀 奶酪** 图案（尺寸提升至 24px~30px）。
   - 点击不同图案可原地炸出对应专属配色的 8 颗 `7x7` 方格像素碎屑；点击第一个 Block 开始输入或打开任意文章时，雪花与 `UniBot` 小游戏自动联动休眠（0% CPU 消耗）。

## 【全项目已竣工并锁死的文件清单】
- [x] `index.html`, `style.css`, `main.js`, `editor.js`, `syncManager.js`, `telemetryManager.js`, `linkEnhancer.js`, `codeEnhancer.js`, `pixelRunner.js`, `pixelSnow.js`, `settingsManager.js`, `fileTree.js`, `toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.8.7-christmas`)
- [x] `doc/blueprint.md`, `doc/dev-memory.md`, `doc/rod-sync-foundation.md`
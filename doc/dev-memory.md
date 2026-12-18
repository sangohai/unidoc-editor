# 🧠 UniDoc Editor 开发记忆胶囊 (Dev Memory Snapshot)

## 【项目轨道与定位声明 (Track Identity)】
- **Project Track**: **Mainline LTS（个人核心旗舰版 · 长期维护主线项目）**
- **Maintenance Policy**: 零构建依赖、A/B/C 三层纯净管线、双仓库物理分离、低能耗数据驱动演进与 0 数据丢失。

## 【当前版本号与阶段名称】
- **Version**: `v2.7.1-telemetry-tuned`
- **Stage**: 引入低能耗 Browser Runtime 遥测诊断引擎 (`telemetryManager.js`)，并基于首批真实 JSON 日志完成 API 85% 降频减负与日志去噪调优

## 【本轮 (v2.6.3 -> v2.7.1) 新增并锁死的核心特性】
1. **独立低能耗遥测与运行诊断引擎 (`telemetryManager.js`)**：
   - **Browser Runtime 零侵入被动钩子**：通过原生 `PerformanceObserver` 实时统计 `api.github.com` 真实耗时、平均延迟与慢同步 (`>=2500ms`)；通过 `window.onerror`、`unhandledrejection` 与脱敏 `console.error` 代理捕获异常并附带最近 6 步操作面包屑 (`breadcrumbs`)。
   - **超低能耗落盘策略**：所有行为频次 (`actionCounts`) 与 10 秒操作习惯链 (`actionSequences`) 均纯内存累加，仅在切后台 (`visibilitychange === 'hidden'`) 或每 60 秒有变更时批量落盘至 `localStorage`。
   - **开机去噪锁**：过滤启动前 2 秒内系统自动下发的排版初始化指令 (`CHANGE_FONT_SIZE` 等)，确保统计数据 100% 真实。
   - **诊断可视化与 LLM 输出 (`#telemetryModal`，位于 `index.html` 中 `#insertVideoModal` 正下方)**：集成于右上角 `☰` 汉堡菜单，支持 4 项健康指标卡片展示、一键复制脱敏 JSON 给 LLM 分析、导出本地 JSON 及按需备份至云端 `notes/.unidoc-telemetry.json`。
2. **基于首批真实诊断日志完成的 API 85% 节流减负优化 (`syncManager.js` & `fileTree.js`)**：
   - 诊断发现旧版 10 秒心跳 + `pointerdown` + 重复 `focus` 监听在 4.5 分钟内消耗 160 次 API 请求（存在多端并发触碰 GitHub 5000次/小时 限流风险）。
   - 优化方案：文档前台心跳调整为 **20 秒**、目录与星标错峰改为 **60 秒 (每 3 次心跳)**、统一收口唤醒防抖冷却期至 **15 秒**，移除 `pointerdown` 过频触发与 `fileTree.js` 重复 `focus` 监听，API 消耗直降 85%。

## 【全项目已竣工并锁死的文件清单】
- [x] `index.html`, `style.css`, `main.js`, `editor.js`, `syncManager.js`, `telemetryManager.js`, `settingsManager.js`, `fileTree.js`, `toolbarManager.js`, `clipboardManager.js`, `exportManager.js`, `charPicker.js`, `connector.js`, `api.js`, `sw.js` (`unidoc-cache-v2.7.1-native`)
- [x] `doc/blueprint.md`, `doc/dev-memory.md`
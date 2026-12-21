// telemetryManager.js - 低能耗 Browser Runtime 被动诊断与操作遥测引擎 (v2.7.0)
// 架构铁律：纯内存攒批聚合 + 切后台批量落盘 + 100% 隐私脱敏 (绝不记录任何笔记正文与 Token)
const TelemetryManager = {
    storageKey: 'unidoc_telemetry_v2',
    cloudPath: 'notes/.unidoc-telemetry.json',
    appVersion: 'v2.8.6-christmas-edition',

    // 内存聚合状态树 (LLM 友好型自描述 JSON 结构)
    state: null,
    isDirty: false,
    lastActionName: null,
    lastActionTime: 0,
    breadcrumbs: [], // 滚动保留最近 6 步操作，发生报错时附带还原案发现场
    flushTimer: null,
    bootTime: Date.now(),

    MAX_EVENTS: 100, // 环形缓冲区上限，防存储膨胀

    init() {
        this._loadFromLocal();
        this._updateDeviceMeta();
        this._hookBrowserRuntimeErrors();
        this._hookRuntimePerformanceObserver();
        this._bindLifecycleFlush();
        this._bindModalEvents();
        console.log('📊 [TelemetryManager] 低能耗 Runtime 诊断与遥测引擎已就绪');
    },

    _createDefaultState() {
        return {
            meta: {
                app: 'UniDoc Editor',
                version: this.appVersion,
                device: this._detectDeviceProfile(),
                firstSeenAt: new Date().toISOString(),
                lastActiveAt: new Date().toISOString()
            },
            summary: {
                totalSessions: 0,
                actionCounts: {},        // 按钮与核心操作频次统计
                actionSequences: {},     // 连续操作习惯链 (10秒内 A -> B 组合频次)
                syncMetrics: {
                    totalApiCalls: 0,
                    avgLatencyMs: 0,
                    maxLatencyMs: 0,
                    slowCallsCount: 0,   // > 2500ms 的慢同步次数
                    conflictMerges: 0,   // 409 块级冲突自动合并次数
                    errorCount: 0
                }
            },
            recentEvents: []             // 环形滚动异常、慢同步与关键诊断事件
        };
    },

    _detectDeviceProfile() {
        const ua = navigator.userAgent || '';
        let os = 'PC';
        if (/Android/i.test(ua)) os = 'Android';
        else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
        else if (/Mac/i.test(ua)) os = 'macOS';
        else if (/Windows/i.test(ua)) os = 'Windows';

        const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        const mode = isStandalone ? 'PWA' : 'Web';
        return `${os}-${mode} (${window.innerWidth}x${window.innerHeight})`;
    },

    _loadFromLocal() {
        try {
            const raw = localStorage.getItem(this.storageKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.summary && parsed.summary.syncMetrics) {
                    this.state = parsed;
                }
            }
        } catch (e) {}

        if (!this.state) {
            this.state = this._createDefaultState();
        }
        this.state.summary.totalSessions = (this.state.summary.totalSessions || 0) + 1;
        this.isDirty = true;
    },

    _updateDeviceMeta() {
        if (!this.state) return;
        this.state.meta.version = this.appVersion;
        this.state.meta.device = this._detectDeviceProfile();
        this.state.meta.lastActiveAt = new Date().toISOString();
    },

    // =========================================================================
    // 1. 零能耗内存行为记录 (搭车 Connector 与关键手势，仅做 RAM 计数器 +1)
    // =========================================================================
    recordAction(actionName) {
        if (!this.state || !actionName) return;
        if ((Date.now() - this.bootTime < 2000) && ['CHANGE_FONT_SIZE', 'CHANGE_FONT_FAMILY', 'CHANGE_SYNTAX_THEME'].includes(actionName)) {
        return;
        }
        const now = Date.now();
        const counts = this.state.summary.actionCounts;
        counts[actionName] = (counts[actionName] || 0) + 1;

        // 记录 10 秒内连续触发的两个不同动作组合，挖掘用户的操作习惯链
        if (this.lastActionName && this.lastActionName !== actionName && (now - this.lastActionTime <= 10000)) {
            const seqKey = `${this.lastActionName} -> ${actionName}`;
            const seqs = this.state.summary.actionSequences;
            seqs[seqKey] = (seqs[seqKey] || 0) + 1;
        }

        this.lastActionName = actionName;
        this.lastActionTime = now;

        // 维护最近 6 步操作面包屑 (仅内存)
        this.breadcrumbs.push(`${new Date().toTimeString().slice(0, 8)}:${actionName}`);
        if (this.breadcrumbs.length > 6) this.breadcrumbs.shift();

        this.isDirty = true;
    },

    recordEvent(type, detailObj = {}) {
        if (!this.state) return;
        const entry = {
            t: new Date().toISOString(),
            type: type,
            device: this._detectDeviceProfile(),
            ...detailObj
        };

        if (type === 'RUNTIME_ERROR' || type === 'CONSOLE_ERROR' || type === 'SYNC_ERROR') {
            entry.breadcrumbs = [...this.breadcrumbs];
            this.state.summary.syncMetrics.errorCount = (this.state.summary.syncMetrics.errorCount || 0) + 1;
        } else if (type === 'CONFLICT_MERGE') {
            this.state.summary.syncMetrics.conflictMerges = (this.state.summary.syncMetrics.conflictMerges || 0) + 1;
        }

        this.state.recentEvents.push(entry);
        if (this.state.recentEvents.length > this.MAX_EVENTS) {
            this.state.recentEvents.shift();
        }
        this.isDirty = true;
    },

    // =========================================================================
    // 2. Browser Runtime 原生被动钩子 (平时完全休眠 0 耗电，有错或请求完成才触发)
    // =========================================================================
    _hookBrowserRuntimeErrors() {
        // A. 全局 JS 运行时异常捕获
        window.addEventListener('error', (event) => {
            if (!event || !event.message) return;
            this.recordEvent('RUNTIME_ERROR', {
                msg: String(event.message).slice(0, 220),
                file: event.filename ? event.filename.split('/').pop() : 'unknown',
                line: event.lineno || 0
            });
        });

        // B. 未捕获的 Promise 异步拒绝 (如网络断流、GitHub 403/409/500 报错)
        window.addEventListener('unhandledrejection', (event) => {
            const reason = event.reason;
            const msg = reason && reason.message ? reason.message : String(reason || 'Unhandled Rejection');
            this.recordEvent('RUNTIME_ERROR', {
                msg: msg.slice(0, 220),
                source: 'PromiseRejection'
            });
        });

        // C. 轻量级 console.error 被动提取代理 (不影响原控制台打印)
        if (console && typeof console.error === 'function' && !console._unidocWrapped) {
            const origError = console.error.bind(console);
            console.error = (...args) => {
                origError(...args);
                try {
                    const text = args.map(a => {
                        if (a instanceof Error) return a.message;
                        if (typeof a === 'object') return JSON.stringify(a).slice(0, 120);
                        return String(a);
                    }).join(' ').slice(0, 240);

                    // 脱敏保护：绝不记录任何可能包含 ghp_ Token 的字符串
                    if (!text.includes('ghp_') && !text.includes('Bearer ')) {
                        this.recordEvent('CONSOLE_ERROR', { msg: text });
                    }
                } catch (e) {}
            };
            console._unidocWrapped = true;
        }
    },

    // D. 浏览器原生 Runtime PerformanceObserver：零侵入直接读取 GitHub API 真实网络耗时！
    _hookRuntimePerformanceObserver() {
        if (typeof PerformanceObserver === 'undefined') return;
        try {
            const observer = new PerformanceObserver((list) => {
                const entries = list.getEntries();
                const metrics = this.state?.summary?.syncMetrics;
                if (!metrics) return;

                entries.forEach(entry => {
                    if (entry.name && entry.name.includes('api.github.com')) {
                        const ms = Math.round(entry.duration || 0);
                        if (ms <= 0) return;

                        const prevTotal = metrics.totalApiCalls || 0;
                        const prevAvg = metrics.avgLatencyMs || 0;
                        metrics.totalApiCalls = prevTotal + 1;
                        metrics.avgLatencyMs = Math.round(((prevAvg * prevTotal) + ms) / metrics.totalApiCalls);
                        if (ms > (metrics.maxLatencyMs || 0)) metrics.maxLatencyMs = ms;

                        // 如果某次 GitHub API 耗时超过 2500ms，自动记录慢同步事件供排查
                        if (ms >= 2500) {
                            metrics.slowCallsCount = (metrics.slowCallsCount || 0) + 1;
                            const cleanEndpoint = entry.name.replace(/https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+/, '').split('?')[0];
                            this.recordEvent('SYNC_SLOW', { ms, endpoint: cleanEndpoint });
                        }
                        this.isDirty = true;
                    }
                });
            });
            observer.observe({ entryTypes: ['resource'] });
        } catch (err) {
            console.warn('PerformanceObserver 初始化跳过:', err.message);
        }
    },

    // =========================================================================
    // 3. 超低能耗批量落盘策略 (仅切后台/锁屏 或 每 60 秒有变更时写一次 localStorage)
    // =========================================================================
    flushToLocal() {
        if (!this.isDirty || !this.state) return;
        try {
            this._updateDeviceMeta();
            localStorage.setItem(this.storageKey, JSON.stringify(this.state));
            this.isDirty = false;
        } catch (e) {}
    },

    _bindLifecycleFlush() {
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                this.flushToLocal();
            }
        });
        window.addEventListener('beforeunload', () => this.flushToLocal());

        // 每 60 秒若内存有变更才落盘一次，极致省电
        this.flushTimer = setInterval(() => {
            if (this.isDirty) this.flushToLocal();
        }, 60000);
    },

    // =========================================================================
    // 4. 生成给 LLM 分析的提纯 JSON 报告 & 可视化诊断弹窗
    // =========================================================================
    async generateReportJSON() {
        this.flushToLocal();
        const report = JSON.parse(JSON.stringify(this.state));
        report.meta.exportedAt = new Date().toISOString();

        // 顺手读取当前浏览器的存储水位 (IndexedDB 估算占用)
        if (navigator.storage && typeof navigator.storage.estimate === 'function') {
            try {
                const est = await navigator.storage.estimate();
                report.meta.storageUsedKB = Math.round((est.usage || 0) / 1024);
            } catch (e) {}
        }

        // 对按钮频次与操作习惯链按从高到低排序，方便 LLM 一眼抓重点
        const sortObjDesc = (obj, limit = 20) => {
            return Object.entries(obj || {})
                .sort((a, b) => b[1] - a[1])
                .slice(0, limit)
                .reduce((acc, [k, v]) => { acc[k] = v; return acc; }, {});
        };

        report.summary.actionCounts = sortObjDesc(report.summary.actionCounts, 25);
        report.summary.actionSequences = sortObjDesc(report.summary.actionSequences, 15);
        return JSON.stringify(report, null, 2);
    },

    async openModal() {
        const modalEl = document.getElementById('telemetryModal');
        if (!modalEl) return;

        const jsonStr = await this.generateReportJSON();
        const metrics = this.state.summary.syncMetrics;

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
        setTxt('tel-stat-api', metrics.totalApiCalls || 0);
        setTxt('tel-stat-latency', (metrics.avgLatencyMs || 0) + ' ms');
        setTxt('tel-stat-slow', metrics.slowCallsCount || 0);
        setTxt('tel-stat-errors', metrics.errorCount || 0);

        const viewEl = document.getElementById('telemetry-json-view');
        if (viewEl) viewEl.value = jsonStr;

        new bootstrap.Modal(modalEl).show();
    },

    _bindModalEvents() {
        // 1. 汉堡菜单入口点击打开诊断弹窗
        document.getElementById('btn-open-telemetry')?.addEventListener('click', (e) => {
            e.preventDefault();
            this.openModal();
        });

        // 2. 一键复制 JSON 给 LLM 分析
        document.getElementById('btn-tel-copy')?.addEventListener('click', async () => {
            const jsonStr = await this.generateReportJSON();
            try {
                await navigator.clipboard.writeText(jsonStr);
                Toast.show('📋 诊断 JSON 已复制，可直接粘贴给 AI 分析！', 'success');
            } catch (e) {
                Toast.show('复制失败，请手动全选文本框复制', 'warning');
            }
        });

        // 3. 导出本地 JSON 文件
        document.getElementById('btn-tel-download')?.addEventListener('click', async () => {
            const jsonStr = await this.generateReportJSON();
            const fileName = `unidoc-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
            if (typeof ExportManager !== 'undefined' && typeof ExportManager.downloadBlob === 'function') {
                ExportManager.downloadBlob(jsonStr, fileName, 'application/json');
                Toast.show(`📥 已导出 ${fileName}`, 'success');
            }
        });

        // 4. 按需手动备份到云端数据仓库 (方便把手机日志同步到 PC 查看)
        document.getElementById('btn-tel-cloud')?.addEventListener('click', async () => {
            if (typeof GitHubAPI === 'undefined') return;
            const jsonStr = await this.generateReportJSON();
            Toast.show('☁️ 正在备份诊断日志至数据仓库...', 'info');
            try {
                let sha = null;
                try {
                    const existing = await GitHubAPI.getFile(this.cloudPath);
                    sha = existing.sha;
                } catch (e) {}
                await GitHubAPI.saveFile(this.cloudPath, jsonStr, sha, 'Backup UniDoc Telemetry Log');
                Toast.show('✅ 已备份至云端 notes/.unidoc-telemetry.json', 'success');
            } catch (err) {
                Toast.show(`云端备份失败: ${err.message}`, 'error');
            }
        });

        // 5. 清空重置本地日志
        document.getElementById('btn-tel-clear')?.addEventListener('click', () => {
            if (!confirm('确定要清空当前设备积累的本地操作与诊断日志吗？')) return;
            this.state = this._createDefaultState();
            this.breadcrumbs = [];
            this.isDirty = true;
            this.flushToLocal();
            this.openModal();
            Toast.show('🧹 本地诊断日志已清空重置', 'info');
        });
    }
};
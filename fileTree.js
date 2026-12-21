// fileTree.js - 侧边栏、极速本地检索与【新建文档0延迟上榜 + 跨端目录/星标自动同步】引擎 (v2.6.2)
const FileTree = {
    container: null,
    searchInput: null,
    onFileClick: null,
    onDeleteClick: null,
    onRenameClick: null,
    
    currentFilesCache: [], 
    // 🌟 记录本机刚刚新建的文件 (免疫 GitHub 目录 API 3~5秒的索引延迟)
    recentLocalCreations: new Map(),

    init(onFileClickCallback, onDeleteClickCallback, onRenameClickCallback) {
        this.container = document.getElementById('file-tree');
        this.searchInput = document.getElementById('input-search-files');
        this.onFileClick = onFileClickCallback;
        this.onDeleteClick = onDeleteClickCallback; 
        this.onRenameClick = onRenameClickCallback;
        
        document.getElementById('btn-refresh-tree-pc')?.addEventListener('click', () => this.load(true));
        document.getElementById('btn-refresh-tree-mobile')?.addEventListener('click', () => this.load(true));


        this.initSearchEngine();
    },

    initSearchEngine() {
        if (!this.searchInput) return;
        this.searchInput.addEventListener('input', (e) => {
            const searchTerm = e.target.value.toLowerCase().trim();
            const rows = this.container.querySelectorAll('.file-row');
            
            rows.forEach(row => {
                const fileName = (row.dataset.name || '').toLowerCase();
                if (fileName.includes(searchTerm)) {
                    row.style.setProperty('display', 'flex', 'important');
                } else {
                    row.style.setProperty('display', 'none', 'important');
                }
            });
        });
    },

    _getPinnedList() {
        if (typeof SettingsManager !== 'undefined' && typeof SettingsManager.getPinned === 'function') {
            return SettingsManager.getPinned();
        }
        return [];
    },

    // 🌟 v2.8.4 记录并读取每篇文章的访问次数 (纯本地 0 网络开销)
    _getVisitStats() {
        try {
            return JSON.parse(localStorage.getItem('unidoc_doc_visits') || '{}');
        } catch (e) {
            return {};
        }
    },

    recordFileVisit(path) {
        if (!path) return;
        const stats = this._getVisitStats();
        stats[path] = (stats[path] || 0) + 1;
        try {
            localStorage.setItem('unidoc_doc_visits', JSON.stringify(stats));
        } catch (e) {}
        this._refreshVisitBarsUI();
    },

    _refreshVisitBarsUI() {
        if (!this.container) return;
        const stats = this._getVisitStats();
        const maxVisits = Math.max(1, ...Object.values(stats));
        this.container.querySelectorAll('.file-row').forEach(row => {
            const p = row.dataset.path;
            const count = stats[p] || 0;
            const pct = count > 0 ? Math.max(6, Math.round((count / maxVisits) * 100)) : 0;
            const bar = row.querySelector('.file-visit-bar');
            if (bar) bar.style.width = `${pct}%`;
            row.title = count > 0 ? `${row.dataset.name} (已访问 ${count} 次)` : row.dataset.name;
        });
    },

    // 🌟 核心修复 1：本机新建或重命名文档成功后，0 毫秒立即注入左侧列表并高亮（不等待 GitHub API 索引延迟！）
    upsertFileLocally(fileObj) {
        if (!fileObj || !fileObj.path) return;
        this.recentLocalCreations.set(fileObj.path, { ...fileObj, createdAt: Date.now() });

        const existingIdx = this.currentFilesCache.findIndex(f => f.path === fileObj.path);
        if (existingIdx > -1) {
            this.currentFilesCache[existingIdx] = { ...this.currentFilesCache[existingIdx], ...fileObj };
        } else {
            this.currentFilesCache.push(fileObj);
        }

        this.render(this.currentFilesCache);
        this.setActive(fileObj.path);
    },

    removeFileLocally(path) {
        if (!path) return;
        this.recentLocalCreations.delete(path);
        this.currentFilesCache = this.currentFilesCache.filter(f => f.path !== path);
        this.render(this.currentFilesCache);
        if (typeof AppState !== 'undefined' && AppState.currentFilePath) {
            this.setActive(AppState.currentFilePath);
        }
    },

    // 将云端拉取的文件列表与本机 15 秒内刚新建的文件智能合并，防止被 GitHub 缓存延迟冲掉
    _mergeWithRecentCreations(remoteFiles) {
        const list = Array.isArray(remoteFiles) ? [...remoteFiles] : [];
        const now = Date.now();
        this.recentLocalCreations.forEach((fileObj, path) => {
            if (now - fileObj.createdAt > 15000) {
                this.recentLocalCreations.delete(path);
            } else if (!list.some(f => f.path === path)) {
                list.push({ name: fileObj.name, path: fileObj.path, sha: fileObj.sha, type: 'file' });
            }
        });
        return list;
    },

    // 🌟 核心修复 2：10 秒智能心跳与窗口唤醒时，同时静默检查【云端星标】与【云端新建/删除文档目录】！
    async syncPinsFromCloudSilently() {
        if (!navigator.onLine || typeof SettingsManager === 'undefined') return;
        try {
            const [pinChanged, rawRemoteFiles] = await Promise.all([
                SettingsManager.pullLatest(),
                GitHubAPI.getFiles('notes')
            ]);

            const remoteFiles = this._mergeWithRecentCreations(rawRemoteFiles).filter(f => !f.name.startsWith('.'));
            const oldSignature = this.currentFilesCache.map(f => `${f.path}:${f.sha}`).sort().join('|');
            const newSignature = remoteFiles.map(f => `${f.path}:${f.sha}`).sort().join('|');
            const filesChanged = (oldSignature !== newSignature);

            if (pinChanged || filesChanged) {
                this.currentFilesCache = remoteFiles;
                this.render(this.currentFilesCache);
                if (this.searchInput && this.searchInput.value) {
                    this.searchInput.dispatchEvent(new Event('input'));
                }
                if (typeof AppState !== 'undefined' && AppState.currentFilePath) {
                    this.setActive(AppState.currentFilePath);
                }
            }
        } catch (e) {}
    },

    async togglePin(path) {
        if (typeof SettingsManager === 'undefined') return;
        if (!Array.isArray(SettingsManager.data.pinned)) SettingsManager.data.pinned = [];

        const pList = SettingsManager.data.pinned;
        const idx = pList.indexOf(path);
        const isNowPinned = (idx === -1);

        if (isNowPinned) pList.push(path);
        else pList.splice(idx, 1);

        localStorage.removeItem('unidoc_pinned_files');
        this.render(this.currentFilesCache);
        if (typeof AppState !== 'undefined' && AppState.currentFilePath) {
            this.setActive(AppState.currentFilePath);
        }

        try {
            await SettingsManager.save();
            Toast.show(isNowPinned ? '⭐ 已星标置顶 (已同步云端)' : '已取消星标 (已同步云端)', 'success');
        } catch (err) {
            Toast.show(`云端星标同步失败: ${err.message}`, 'error');
        }
    },

    async load(forcePullCloudSettings = false) {
        this.container = document.getElementById('file-tree');
        if (!this.currentFilesCache.length) {
            this.container.innerHTML = '<div class="text-muted small p-2"><i class="fa-solid fa-spinner fa-spin me-2"></i>正在拉取云端数据...</div>';
        }
        try {
            if (forcePullCloudSettings && typeof SettingsManager !== 'undefined' && typeof SettingsManager.pullLatest === 'function') {
                await SettingsManager.pullLatest();
            }

            const rawFiles = await GitHubAPI.getFiles('notes');
            const files = this._mergeWithRecentCreations(rawFiles).filter(f => !f.name.startsWith('.'));
            this.currentFilesCache = files; 
            this.render(files);
            
            if (this.searchInput && this.searchInput.value) {
                this.searchInput.dispatchEvent(new Event('input'));
            }
            if (typeof AppState !== 'undefined' && AppState.currentFilePath) {
                this.setActive(AppState.currentFilePath);
            }
        } catch (error) {
            if (error.message === 'NOT_CONFIGURED') {
                this.container.innerHTML = '<div class="text-warning small p-2"><i class="fa-solid fa-triangle-exclamation me-1"></i>请先配置 GitHub Token</div>';
            } else {
                this.container.innerHTML = `<div class="text-danger small p-2">加载失败: ${error.message}</div>`;
            }
        }
    },

    render(files) {
        if (!files || files.length === 0) {
            this.container.innerHTML = '<div class="text-muted small p-2">目录为空</div>';
            return;
        }

        const pinned = this._getPinnedList();

        let sortedFiles = [...files];
        sortedFiles.sort((a, b) => {
            const aPinned = pinned.includes(a.path);
            const bPinned = pinned.includes(b.path);
            
            if (aPinned && !bPinned) return -1;
            if (!aPinned && bPinned) return 1;
            return a.name.localeCompare(b.name, 'zh-CN'); 
        });

        this.container.innerHTML = ''; 
        
        sortedFiles.forEach(file => {
            const isPinned = pinned.includes(file.path);
            const rowDiv = document.createElement('div');
            rowDiv.className = `file-row d-flex justify-content-between align-items-center mb-1 px-2 py-1 rounded ${isPinned ? 'is-pinned-row' : ''}`;
            rowDiv.dataset.name = file.name; 
            rowDiv.dataset.path = file.path;
            
            const itemDiv = document.createElement('div');
            itemDiv.className = 'file-item text-truncate flex-grow-1 py-1';
            itemDiv.dataset.path = file.path;
            
            let iconClass = 'fa-solid fa-file-lines'; 
            if (file.name.endsWith('.md')) iconClass = 'fa-brands fa-markdown';
            else if (file.name.endsWith('.html')) iconClass = 'fa-brands fa-html5';
            else if (file.name.match(/\.(json|yaml|yml)$/i)) iconClass = 'fa-solid fa-file-code';

            itemDiv.innerHTML = `<i class="${iconClass} me-2 icon-indicator"></i><span>${file.name}</span>`;
            
            const actionDiv = document.createElement('div');
            actionDiv.className = `file-actions d-flex align-items-center ms-2 flex-shrink-0 ${isPinned ? 'show-actions' : ''}`;

            const pinBtn = document.createElement('i');
            pinBtn.className = isPinned ? 'fa-solid fa-star star-pinned p-1 me-1 action-btn' : 'fa-regular fa-star p-1 me-1 action-btn';
            pinBtn.title = isPinned ? "取消星标置顶" : "设为星标置顶";

            const renameBtn = document.createElement('i');
            renameBtn.className = 'fa-solid fa-pen-to-square p-1 me-1 action-btn';
            renameBtn.title = "重命名";

            const delBtn = document.createElement('i');
            delBtn.className = 'fa-solid fa-trash-can p-1 action-btn';
            delBtn.title = "删除文件";

            actionDiv.appendChild(pinBtn);
            actionDiv.appendChild(renameBtn);
            actionDiv.appendChild(delBtn);

            rowDiv.appendChild(itemDiv);
            rowDiv.appendChild(actionDiv);

            const visitBar = document.createElement('div');
            visitBar.className = 'file-visit-bar';
            visitBar.style.width = '0%';
            rowDiv.appendChild(visitBar);
            
            rowDiv.addEventListener('click', () => {
                if (typeof AppState !== 'undefined' && !AppState.isDirty && !AppState.hasUnsavedHomeDraft) {
                    this.setActive(file.path);
                }
                const offcanvasEl = document.getElementById('sidebarOffcanvas');
                const offcanvasInstance = offcanvasEl ? bootstrap.Offcanvas.getInstance(offcanvasEl) : null;
                if (offcanvasInstance) offcanvasInstance.hide();
                if (this.onFileClick) this.onFileClick(file);
            });

            pinBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.togglePin(file.path);
            });

            renameBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (this.onRenameClick) this.onRenameClick(file);
            });

            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (this.onDeleteClick) this.onDeleteClick(file);
            });

            this.container.appendChild(rowDiv);
        }); this._refreshVisitBarsUI();
    },

    setActive(path) {
        if (!this.container) return;
        const rows = this.container.querySelectorAll('.file-row');
        rows.forEach(row => {
            const item = row.querySelector('.file-item');
            const actionDiv = row.querySelector('.file-actions');
            const isMatch = (row.dataset.path === path) || (item && item.dataset.path === path);

            if (isMatch) {
                row.classList.add('active');
                item?.classList.add('active');
                actionDiv?.classList.add('show-actions');
            } else {
                row.classList.remove('active');
                item?.classList.remove('active');
                if (!row.classList.contains('is-pinned-row')) {
                    actionDiv?.classList.remove('show-actions');
                }
            }
        });
    }
};
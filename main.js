// main.js - 核心调度指挥中心 (v2.6.0 首页速记自动建档 + 右下角多媒体圆形快捷舱版)
const ThemeManager = {
    init() {
        const savedMode = localStorage.getItem('unidoc_theme_mode') || 'light';
        const savedColor = localStorage.getItem('unidoc_nav_color') || 'bg-dark';
        this.applyMode(savedMode);
        this.applyNavColor(savedColor);

        document.querySelectorAll('.theme-mode-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.applyMode(e.currentTarget.dataset.mode);
            });
        });

        document.querySelectorAll('.theme-nav-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.applyNavColor(e.currentTarget.dataset.color);
            });
        });
    },

    applyMode(mode) {
        document.documentElement.setAttribute('data-bs-theme', mode);
        localStorage.setItem('unidoc_theme_mode', mode);
        document.querySelectorAll('.theme-mode-btn').forEach(b => b.classList.remove('active'));
        document.querySelector(`.theme-mode-btn[data-mode="${mode}"]`)?.classList.add('active');
    },

    applyNavColor(colorClass) {
        const nav = document.getElementById('top-navbar');
        nav.classList.remove('bg-dark', 'bg-primary', 'bg-success');
        nav.classList.add(colorClass);
        localStorage.setItem('unidoc_nav_color', colorClass);
        document.querySelectorAll('.theme-nav-btn').forEach(b => b.classList.remove('active'));
        document.querySelector(`.theme-nav-btn[data-color="${colorClass}"]`)?.classList.add('active');
    }
};

const AppState = {
    currentFilePath: null, 
    currentFileSha: null,  
    isDirty: false,        
    isSaving: false,
    hasUnsavedHomeDraft: false, // 🌟 标记用户是否在首页预留 Block 中输入或粘贴了速记草稿
    pendingDraftContent: null   // 暂存待建档保存的首页草稿内容
};

const UI = {
    statusEl: document.getElementById('save-status'),
    btnSaveEl: document.getElementById('btn-save'),
    barEl: document.getElementById('sync-progress-bar'),

    setSaved() {
        this.btnSaveEl?.classList.remove('is-dirty', 'is-syncing', 'is-offline');
        this.btnSaveEl?.classList.add('is-synced');
        if (this.barEl) this.barEl.style.width = '100%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-check-circle me-1"></i><span>已完成同步</span>';
        }
        AppState.isDirty = false;
        AppState.hasUnsavedHomeDraft = false;
    },
    setUnsaved() {
        this.btnSaveEl?.classList.remove('is-synced', 'is-syncing', 'is-offline');
        this.btnSaveEl?.classList.add('is-dirty');
        if (this.barEl) this.barEl.style.width = '45%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-bolt me-1"></i><span>45% 待同步</span>';
        }
        AppState.isDirty = true;
    },
    // 🌟 首页速记草稿专属提示状态
    setHomeDraftReady() {
        this.btnSaveEl?.classList.remove('is-synced', 'is-syncing', 'is-offline');
        this.btnSaveEl?.classList.add('is-dirty');
        if (this.barEl) this.barEl.style.width = '50%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-file-circle-plus me-1"></i><span>新草稿 · 点击保存</span>';
        }
        AppState.hasUnsavedHomeDraft = true;
        AppState.isDirty = true;
    },
    setSaving() {
        this.btnSaveEl?.classList.remove('is-synced', 'is-dirty', 'is-offline');
        this.btnSaveEl?.classList.add('is-syncing');
        if (this.barEl) this.barEl.style.width = '82%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-rotate fa-spin me-1"></i><span>82% 同步中...</span>';
        }
    },
    setLoading() {
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i><span>加载中...</span>';
        }
    },
    showGlobalLoader(text = '处理中...') {
        document.getElementById('global-loader-text').innerText = text;
        document.getElementById('global-loader').classList.remove('d-none');
        document.getElementById('global-loader').classList.add('d-flex');
    },
    hideGlobalLoader() {
        document.getElementById('global-loader').classList.remove('d-flex');
        document.getElementById('global-loader').classList.add('d-none');
    }
};

function getLanguageFromFileName(fileName) {
    const ext = fileName.split('.').pop().toLowerCase();
    if (ext === 'md' || ext === 'html') return 'markdown';
    if (ext === 'json') return 'json';
    if (ext === 'yaml' || ext === 'yml') return 'yaml';
    if (ext === 'txt') return 'plaintext';
    return 'plaintext';
}

async function handleFileSelected(file) {
    // 🌟 如果用户在首页输入了新内容但未留意右上角胶囊保存，切换文档时主动弹出醒目的消息面板提醒命名和保存！
    if (!AppState.currentFilePath && AppState.hasUnsavedHomeDraft) {
        AppState.pendingSwitchTargetFile = file;
        const alertModalEl = document.getElementById('unsavedDraftModal');
        if (alertModalEl) {
            new bootstrap.Modal(alertModalEl).show();
            return;
        }
    }

    const lang = getLanguageFromFileName(file.name);
    FileTree.setActive(file.path);
    if (typeof PixelRunner !== 'undefined') PixelRunner.checkVisibility();
    if (typeof FileTree !== 'undefined' && typeof FileTree.recordFileVisit === 'function') {
        FileTree.recordFileVisit(file.path);
    }
    if (typeof SyncManager !== 'undefined') {
        try {
            await SyncManager.openDocument(file, lang);
            FileTree.setActive(file.path);
        } catch (error) {
            Toast.show(`读取失败: ${error.message}`, 'error');
            if (typeof EditorManager !== 'undefined') {
                EditorManager.setContent(`读取失败: ${error.message}`, 'plaintext');
            }
        }
        return;
    }

    UI.setLoading();
    try {
        const fileData = await GitHubAPI.getFile(file.path);
        AppState.currentFilePath = file.path;
        AppState.currentFileSha = fileData.sha;
        if (typeof EditorManager !== 'undefined') {
            EditorManager.setContent(fileData.content, lang);
        }
        UI.setSaved();
    } catch (error) {
        Toast.show(`读取失败: ${error.message}`, 'error');
    }
}

// 🌟 v2.8.3 跨文章内联 Hook 瞬移引擎 + 双向往返历史栈 (无需在两篇文章重复互贴 Hook！)
const HookHistoryStack = [];

function updateHookBackPillUI() {
    const btn = document.getElementById('btn-hook-back');
    const label = document.getElementById('hook-back-label');
    if (!btn || !label) return;

    if (HookHistoryStack.length === 0) {
        btn.classList.add('d-none');
    } else {
        const lastPoint = HookHistoryStack[HookHistoryStack.length - 1];
        const shortName = (lastPoint.name || '上一处').replace(/\.[^/.]+$/, '');
        label.innerText = `返回 ${shortName}`;
        btn.classList.remove('d-none');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('btn-hook-back')?.addEventListener('click', async () => {
        if (HookHistoryStack.length === 0) return;
        const origin = HookHistoryStack.pop();
        updateHookBackPillUI();

        if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('HOOK_BACK_RETURN');

        // 若出发点就在当前文章，直接滚回原段落并闪烁；若在原文章，切回原文章并精准定位原段落！
        if (AppState.currentFilePath === origin.path) {
            if (origin.blockId) EditorManager.scrollToBlockById(origin.blockId);
            else if (EditorManager.container) EditorManager.container.scrollTop = origin.scrollTop || 0;
            return;
        }

        const originFile = (typeof FileTree !== 'undefined' && Array.isArray(FileTree.currentFilesCache))
            ? FileTree.currentFilesCache.find(f => f.path === origin.path)
            : { path: origin.path, name: origin.name, sha: origin.sha };

        if (originFile) {
            Toast.show(`↩️ 正在返回 [${origin.name}]...`, 'info');
            await handleFileSelected(originFile);
            setTimeout(() => {
                if (origin.blockId && EditorManager.scrollToBlockById(origin.blockId)) {
                    return;
                }
                if (EditorManager.container && typeof origin.scrollTop === 'number') {
                    EditorManager.container.scrollTop = origin.scrollTop;
                }
            }, 180);
        }
    });
});

window.navigateToUniDocHook = async (hookUrl) => {
    if (!hookUrl || !hookUrl.startsWith('unidoc://')) return;
    const raw = hookUrl.replace('unidoc://', '');
    const [encodedFile, blockId] = raw.split('#');
    const fileName = decodeURIComponent(encodedFile || '').trim();
    if (!fileName) return;

    const targetPath = fileName.startsWith('notes/') ? fileName : `notes/${fileName}`;
    if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('HOOK_JUMP');

    // 🌟 瞬移出发前，自动将当前所在的【文章 + 精确段落 ID + 滚动位置】压入历史栈，供随时一键返回！
    if (AppState.currentFilePath) {
        const originBlockId = (typeof EditorManager !== 'undefined' && EditorManager.activeBlock)
            ? EditorManager.activeBlock.getAttribute('data-block-id')
            : null;
        HookHistoryStack.push({
            path: AppState.currentFilePath,
            name: AppState.currentFilePath.replace(/^notes\//, ''),
            sha: AppState.currentFileSha,
            blockId: originBlockId,
            scrollTop: EditorManager?.container ? EditorManager.container.scrollTop : 0
        });
        if (HookHistoryStack.length > 15) HookHistoryStack.shift();
        updateHookBackPillUI();
    }

    // 情况 A：目标就在当前文章内
    if (AppState.currentFilePath === targetPath) {
        if (blockId && EditorManager.scrollToBlockById(blockId)) {
            Toast.show(`⚓ 已定位至目标内容块`, 'success');
        }
        return;
    }

    // 情况 B：目标在另一篇文章内
    const targetFile = (typeof FileTree !== 'undefined' && Array.isArray(FileTree.currentFilesCache))
        ? FileTree.currentFilesCache.find(f => f.path === targetPath || f.name === fileName)
        : null;

    if (!targetFile) {
        HookHistoryStack.pop();
        updateHookBackPillUI();
        return Toast.show(`未找到关联文档 [${fileName}]，请检查是否已重命名或删除`, 'warning');
    }

    Toast.show(`⚡ 正在瞬移至 [${fileName}]...`, 'info');
    await handleFileSelected(targetFile);

    if (blockId) {
        setTimeout(() => {
            const found = EditorManager.scrollToBlockById(blockId);
            if (!found) {
                Toast.show(`已打开 [${fileName}]，但原目标块可能已被删除或合并`, 'info');
            }
        }, 180);
    }
};

async function saveCurrentFile() {
    // 🌟 核心特性：如果当前在首页（未打开任何已有文件），用户点击保存或按 Ctrl+S 时，
    // 自动捕捉首页预留 Block 中的内容，弹出“新建文件”对话框提醒用户输入文档名称与选择格式！
    if (!AppState.currentFilePath) {
        const currentCanvasText = (typeof EditorManager !== 'undefined' && EditorManager.canvas)
            ? EditorManager.canvas.textContent.trim()
            : '';
        const hasMedia = (typeof EditorManager !== 'undefined' && EditorManager.canvas)
            ? Boolean(EditorManager.canvas.querySelector('img, video, iframe'))
            : false;

        if (currentCanvasText.length > 0 || hasMedia) {
            window.openNewFileModalWithDraft();
            return;
        }
        return Toast.show('请先在首页输入内容，或从左侧打开一篇文档', 'info');
    }

    if (typeof SyncManager !== 'undefined') {
        AppState.isDirty = true;
        await SyncManager.syncToCloud(false);
        return;
    }
}

async function handleDeleteFile(file) {
    if (!confirm(`确定要永久删除 [ ${file.name} ] 吗？\n删除后不可恢复！`)) return;

    UI.showGlobalLoader('正在删除文件...');
    try {
        await GitHubAPI.deleteFile(file.path, file.sha);
        FileTree.removeFileLocally(file.path);
        if (typeof SyncManager !== 'undefined') await SyncManager.deleteLocalCache(file.path);
        Toast.show('文件已删除', 'success');
        if (AppState.currentFilePath === file.path) {
            AppState.currentFilePath = null;
            AppState.currentFileSha = null;
            AppState.isDirty = false;
            AppState.hasUnsavedHomeDraft = false;
            if (typeof EditorManager !== 'undefined') EditorManager.setContent('', 'markdown');
            UI.setSaved();
        }
        await FileTree.load();
    } catch (error) {
        Toast.show(`删除失败: ${error.message}`, 'error');
        UI.setSaved();
    } finally {
        UI.hideGlobalLoader();
    }
}

// ==========================================
// 🌟 首页速记自动建档 & 新建文件逻辑
// ==========================================
function setupNewFileLogic() {
    const modalEl = document.getElementById('newFileModal');
    const newFileModal = new bootstrap.Modal(modalEl);
    const titleEl = document.getElementById('newFileModalTitle');
    const hintEl = document.getElementById('draft-save-hint');
    const filenameInput = document.getElementById('input-new-filename');

    // 普通点击左侧“+”按钮：空白新建
    const openBlankNewModal = () => {
        AppState.pendingDraftContent = null;
        if (titleEl) titleEl.innerText = '新建空白文档';
        hintEl?.classList.add('d-none');
        if (filenameInput) filenameInput.value = '';
        newFileModal.show();
        setTimeout(() => filenameInput?.focus(), 200);
    };

    document.getElementById('btn-new-file-pc')?.addEventListener('click', openBlankNewModal);
    document.getElementById('btn-new-file-mobile')?.addEventListener('click', openBlankNewModal);

    // 🌟 当用户在首页预留 Block 输入/粘贴了内容并点击保存时：带着草稿唤起命名与格式选择弹窗
    window.openNewFileModalWithDraft = () => {
        if (typeof EditorManager === 'undefined') return;
        AppState.pendingDraftContent = EditorManager.getContent();

        if (titleEl) titleEl.innerText = '保存首页速记为新文档';
        hintEl?.classList.remove('d-none');

        // 智能提取首页第一行前 15 个有效字符作为推荐默认文件名，方便用户直接确认或修改
        const firstLineText = (EditorManager.canvas?.innerText || '')
            .split('\n')[0]
            .replace(/[\/\\:*?"<>|#]/g, '')
            .trim()
            .substring(0, 15);

        if (filenameInput) {
            filenameInput.value = firstLineText || `速记_${new Date().toISOString().slice(5, 10)}`;
        }
        newFileModal.show();
        setTimeout(() => {
            filenameInput?.focus();
            filenameInput?.select();
        }, 200);
    };

    document.querySelectorAll('.ext-select-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            document.getElementById('btn-new-ext-display').innerText = e.currentTarget.dataset.ext;
        });
    });

    document.getElementById('btn-confirm-new').addEventListener('click', async () => {
        let baseName = filenameInput.value.trim();
        if (!baseName) return Toast.show('请输入新文档的名称', 'error');
        
        baseName = baseName.replace(/[\/\\:*?"<>|]/g, '-');
        const ext = document.getElementById('btn-new-ext-display').innerText.trim();
        const fileName = baseName + ext;
        const path = `notes/${fileName}`;
        
        const draftToSave = AppState.pendingDraftContent;
        AppState.pendingDraftContent = null;
        AppState.hasUnsavedHomeDraft = false;

        newFileModal.hide();
        filenameInput.value = ''; 
        UI.showGlobalLoader('正在创建文档并同步至 GitHub 云端...');

        try {
            let initContent = '';
            if (draftToSave && draftToSave.trim().length > 0) {
                // 如果是从首页预留 Block 速记触发的建档，直接将用户刚才输入/粘贴的内容保存进去！
                if (ext === '.md' || ext === '.html') {
                    initContent = draftToSave;
                } else {
                    initContent = EditorManager.canvas ? EditorManager.canvas.innerText : draftToSave;
                }
            } else {
                if (ext === '.md' || ext === '.html') initContent = `<h1>${baseName}</h1>\n\n<p></p>`;
                else if (ext === '.json') initContent = '{\n\n}';
            }

            const newSha = await GitHubAPI.saveFile(path, initContent, null, 'Create new file via UniDoc');
            if (typeof SyncManager !== 'undefined') {
                await SyncManager.putLocalRecord({
                    path: path,
                    content: initContent,
                    sha: newSha,
                    isDirty: false,
                    updatedAt: Date.now()
                });
            }
            const newFileObj = { path: path, name: fileName, sha: newSha, type: 'file' };
            FileTree.upsertFileLocally(newFileObj);
            await handleFileSelected(newFileObj);
            UI.hideGlobalLoader();
            Toast.show(`🎉 文档 [${fileName}] 创建并保存成功！`, 'success');

            // 后台延迟刷新一次完整目录以保持云端对齐
            setTimeout(() => FileTree.load(), 3000);
        } catch (error) {
            Toast.show(`创建失败: ${error.message}`, 'error');
            UI.hideGlobalLoader();
        }
    });
}

// ==========================================
// 🌟 屏幕底部正中 [➕] 展开式圆形快捷按钮组 & 未保存新文档提醒面板调度
// ==========================================
function setupFloatingQuickActions() {
    const dock = document.getElementById('unidoc-fab-dock');
    const mainTrigger = document.getElementById('fab-main-trigger');
    const imgModalEl = document.getElementById('insertImageModal');
    const videoModalEl = document.getElementById('insertVideoModal');
    const draftAlertModalEl = document.getElementById('unsavedDraftModal');

    const imgModal = imgModalEl ? new bootstrap.Modal(imgModalEl) : null;
    const videoModal = videoModalEl ? new bootstrap.Modal(videoModalEl) : null;

    const closeFabDock = () => dock?.classList.remove('is-open');

    // 点击底部正中 [➕] 主按钮：展开 / 收起上方 3 枚圆形子按钮
    mainTrigger?.addEventListener('click', (e) => {
        e.stopPropagation();
        dock?.classList.toggle('is-open');
    });

    // 点击页面其他空白区域时自动收起子按钮菜单
    document.addEventListener('click', (e) => {
        if (dock && dock.classList.contains('is-open') && !dock.contains(e.target)) {
            closeFabDock();
        }
    });

    // 子按钮 1：插入新内容 Block
    document.getElementById('fab-add-block')?.addEventListener('click', () => {
        closeFabDock();
        if (typeof EditorManager !== 'undefined' && typeof EditorManager.appendNewContentBlock === 'function') {
            EditorManager.appendNewContentBlock();
        }
    });

    // 子按钮 2：插入图片 Block
    window.openInsertImageModal = () => {
        closeFabDock();
        const urlInput = document.getElementById('input-external-img-url');
        const capInput = document.getElementById('input-external-img-caption');
        if (urlInput) urlInput.value = '';
        if (capInput) capInput.value = '';
        imgModal?.show();
    };

    document.getElementById('fab-add-image')?.addEventListener('click', () => {
        window.openInsertImageModal();
    });

    document.getElementById('btn-modal-upload-local-img')?.addEventListener('click', () => {
        imgModal?.hide();
        if (typeof ClipboardManager !== 'undefined' && typeof ClipboardManager.openLocalImagePicker === 'function') {
            ClipboardManager.openLocalImagePicker();
        }
    });

    document.getElementById('btn-confirm-external-img')?.addEventListener('click', () => {
        const url = document.getElementById('input-external-img-url')?.value.trim();
        const cap = document.getElementById('input-external-img-caption')?.value.trim();
        if (!url) return Toast.show('请粘贴有效的外部图片链接 (URL)', 'warning');
        imgModal?.hide();
        if (typeof EditorManager !== 'undefined' && typeof EditorManager.insertExternalImageBlock === 'function') {
            EditorManager.insertExternalImageBlock(url, cap);
        }
    });

    // 子按钮 3：插入视频 Block
    document.getElementById('fab-add-video')?.addEventListener('click', () => {
        closeFabDock();
        const vUrl = document.getElementById('input-external-video-url');
        const vCap = document.getElementById('input-external-video-caption');
        if (vUrl) vUrl.value = '';
        if (vCap) vCap.value = '';
        videoModal?.show();
        setTimeout(() => vUrl?.focus(), 200);
    });

    document.getElementById('btn-confirm-external-video')?.addEventListener('click', () => {
        const url = document.getElementById('input-external-video-url')?.value.trim();
        const cap = document.getElementById('input-external-video-caption')?.value.trim();
        if (!url) return Toast.show('请粘贴外部视频链接', 'warning');
        videoModal?.hide();
        if (typeof EditorManager !== 'undefined' && typeof EditorManager.insertExternalVideoBlock === 'function') {
            EditorManager.insertExternalVideoBlock(url, cap);
        }
    });

    // 🌟 绑定“未保存新文档提醒消息面板”动作
    document.getElementById('btn-draft-alert-save')?.addEventListener('click', () => {
        if (draftAlertModalEl) bootstrap.Modal.getInstance(draftAlertModalEl)?.hide();
        window.openNewFileModalWithDraft();
    });

    document.getElementById('btn-draft-alert-discard')?.addEventListener('click', () => {
        if (draftAlertModalEl) bootstrap.Modal.getInstance(draftAlertModalEl)?.hide();
        AppState.hasUnsavedHomeDraft = false;
        AppState.pendingDraftContent = null;
        AppState.isDirty = false;
        if (AppState.pendingSwitchTargetFile) {
            const target = AppState.pendingSwitchTargetFile;
            AppState.pendingSwitchTargetFile = null;
            handleFileSelected(target);
        }
    });
}

function setupRenameLogic() {
    const renameModal = new bootstrap.Modal(document.getElementById('renameFileModal'));
    window.handleRenameFile = (file) => {
        if (AppState.currentFilePath === file.path && AppState.isDirty) {
            Toast.show('请先保存当前文件的修改，再进行重命名', 'info');
            return;
        }
        const oldName = file.name;
        const extIndex = oldName.lastIndexOf('.');
        const nameWithoutExt = extIndex > 0 ? oldName.substring(0, extIndex) : oldName;
        const ext = extIndex > 0 ? oldName.substring(extIndex) : '';

        document.getElementById('input-rename-filename').value = nameWithoutExt;
        document.getElementById('input-rename-ext').innerText = ext;
        document.getElementById('input-rename-oldpath').value = file.path;
        document.getElementById('input-rename-sha').value = file.sha;
        renameModal.show();
    };

    document.getElementById('btn-confirm-rename').addEventListener('click', async () => {
        let newBaseName = document.getElementById('input-rename-filename').value.trim();
        if (!newBaseName) return Toast.show('文件名不能为空', 'error');
        newBaseName = newBaseName.replace(/[\/\\:*?"<>|]/g, '-');

        const oldPath = document.getElementById('input-rename-oldpath').value;
        const oldSha = document.getElementById('input-rename-sha').value;
        const ext = document.getElementById('input-rename-ext').innerText;
        const newName = newBaseName + ext;
        const newPath = `notes/${newName}`;

        if (oldPath === newPath) return renameModal.hide();

        renameModal.hide();
        UI.showGlobalLoader('正在重命名并同步至 GitHub...');

        try {
            const fileData = await GitHubAPI.getFile(oldPath);
            const newSha = await GitHubAPI.saveFile(newPath, fileData.content, null, `Rename ${oldPath} to ${newPath}`);
            await GitHubAPI.deleteFile(oldPath, oldSha);
            if (typeof SyncManager !== 'undefined') await SyncManager.renameLocalCache(oldPath, newPath, newSha, fileData.content);

            Toast.show('重命名成功！', 'success');
            if (AppState.currentFilePath === oldPath) {
                AppState.currentFilePath = newPath;
                AppState.currentFileSha = newSha;
            }
            await FileTree.load();
        } catch (error) {
            Toast.show(`重命名失败: ${error.message}`, 'error');
        } finally {
            UI.hideGlobalLoader();
        }
    });
}

function setupSidebarResizer() {
    const resizer = document.getElementById('sidebar-resizer');
    const sidebar = document.getElementById('sidebarOffcanvas');
    if (!resizer || !sidebar) return;

    const savedWidth = localStorage.getItem('unidoc_sidebar_width');
    if (savedWidth) {
        sidebar.style.width = savedWidth + 'px';
    }

    let isResizing = false;
    let startX = 0;
    let startWidth = 0;

    resizer.addEventListener('mousedown', (e) => {
        isResizing = true;
        startX = e.clientX;
        startWidth = sidebar.offsetWidth;
        resizer.classList.add('is-resizing');
        document.body.style.cursor = 'col-resize';
        e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
        if (!isResizing) return;
        const newWidth = startWidth + (e.clientX - startX);
        if (newWidth > 150 && newWidth < 800) {
            sidebar.style.width = newWidth + 'px';
        }
    });

    document.addEventListener('mouseup', () => {
        if (isResizing) {
            isResizing = false;
            resizer.classList.remove('is-resizing');
            document.body.style.cursor = '';
            localStorage.setItem('unidoc_sidebar_width', sidebar.style.width.replace('px', ''));
            window.dispatchEvent(new Event('resize')); 
        }
    });

    resizer.addEventListener('dblclick', () => {
        sidebar.style.width = '260px';
        localStorage.setItem('unidoc_sidebar_width', '260');
        window.dispatchEvent(new Event('resize'));
    });
}

function setupCommandPalette() {
    const cmdModal = new bootstrap.Modal(document.getElementById('commandPaletteModal'));
    const searchInput = document.getElementById('input-command-search');
    const listContainer = document.getElementById('command-list-container');
    if (!searchInput || !listContainer) return;

    const commandTree = [
        { name: "📖 打开 85% 沉浸式阅读视图", action: "TOGGLE_PREVIEW", icon: "fa-book-open-reader text-info" },
        { name: "✨ Prompt 提纯 (剔除冗余助词)", action: "OPTIMIZE_PROMPT", icon: "fa-wand-magic-sparkles text-warning" },
        { name: "折叠所有区块 (Fold All)", action: "FOLD_ALL", icon: "fa-compress text-primary" },
        { name: "展开所有区块 (Unfold All)", action: "UNFOLD_ALL", icon: "fa-expand text-primary" },
        { name: "加粗 (Bold)", action: "FORMAT_BOLD", icon: "fa-bold" },
        { name: "斜体 (Italic)", action: "FORMAT_ITALIC", icon: "fa-italic" },
        { name: "荧光笔高亮 (Mark)", action: "FORMAT_MARK", icon: "fa-highlighter text-warning" },
        { name: "插入代码块 (Code Block)", action: "FORMAT_CODE", icon: "fa-code" },
        { name: "原生自动排版 (Format JSON)", action: "FORMAT_DOCUMENT", icon: "fa-align-left" },
        { name: "全选文档 (Select All)", action: "SELECT_ALL", icon: "fa-object-group" },
        { name: "格式清洗机 (Sanitize)", action: "SANITIZE_FORMAT", icon: "fa-eraser" },
        { name: "物理锚点：设为起点", action: "SET_ANCHOR", icon: "fa-flag" },
        { name: "物理锚点：选中至此", action: "SELECT_TO_HERE", icon: "fa-bullseye" },
        { name: "粉碎剪贴板 (Shred Clipboard)", action: "SHRED_CLIPBOARD", icon: "fa-broom text-danger" }
    ];

    const renderCommands = (filterText = '') => {
        listContainer.innerHTML = '';
        const lowerFilter = filterText.toLowerCase();
        
        commandTree.forEach(cmd => {
            if (cmd.name.toLowerCase().includes(lowerFilter)) {
                const btn = document.createElement('button');
                btn.className = 'list-group-item list-group-item-action d-flex align-items-center py-3 border-0 border-bottom';
                const iconClass = cmd.icon.includes('text-') ? cmd.icon : `${cmd.icon} text-secondary`;
                btn.innerHTML = `<i class="fa-solid ${iconClass} me-3 fs-5" style="width:24px;text-align:center;"></i><span class="fs-6">${cmd.name}</span>`;
                
                btn.addEventListener('click', () => {
                    searchInput.blur(); 
                    cmdModal.hide();
                    if (cmd.action === 'TOGGLE_PREVIEW') {
                        document.getElementById('btn-toggle-preview').click();
                    } else if (cmd.action === 'SHRED_CLIPBOARD') {
                        if (typeof ClipboardManager !== 'undefined') ClipboardManager.shredClipboard();
                    } else {
                        if (typeof Connector !== 'undefined') Connector.execute(cmd.action);
                    }
                });
                listContainer.appendChild(btn);
            }
        });
    };

    window.openCommandPalette = () => {
        searchInput.value = '';
        renderCommands();
        cmdModal.show();
        setTimeout(() => searchInput.focus(), 200); 
    };

    searchInput.addEventListener('input', (e) => renderCommands(e.target.value));
}

function bindTypographyEvents() {
    const fontSlider = document.getElementById('input-font-size');
    const fontDisplay = document.getElementById('font-size-display');
    const fontFamilySelect = document.getElementById('input-font-family');
    const syntaxThemeSelect = document.getElementById('input-syntax-theme');

    if (fontSlider && fontDisplay && fontFamilySelect && syntaxThemeSelect) {
        const savedFontSize = localStorage.getItem('unidoc_font_size') || '15';
        const savedFontFamily = localStorage.getItem('unidoc_font_family') || '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
        const savedSyntaxTheme = localStorage.getItem('unidoc_syntax_theme') || 'default';
        
        fontSlider.value = savedFontSize;
        fontDisplay.innerText = savedFontSize + 'px';
        fontFamilySelect.value = savedFontFamily;
        syntaxThemeSelect.value = savedSyntaxTheme;

        if (typeof Connector !== 'undefined') {
            Connector.execute('CHANGE_FONT_SIZE', savedFontSize);
            Connector.execute('CHANGE_FONT_FAMILY', savedFontFamily);
            Connector.execute('CHANGE_SYNTAX_THEME', savedSyntaxTheme);
        }

        fontSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            fontDisplay.innerText = val + 'px';
            localStorage.setItem('unidoc_font_size', val);
            if (typeof Connector !== 'undefined') Connector.execute('CHANGE_FONT_SIZE', val);
        });

        fontFamilySelect.addEventListener('change', (e) => {
            const val = e.target.value;
            localStorage.setItem('unidoc_font_family', val);
            if (typeof Connector !== 'undefined') Connector.execute('CHANGE_FONT_FAMILY', val);
        });

        syntaxThemeSelect.addEventListener('change', (e) => {
            const val = e.target.value;
            localStorage.setItem('unidoc_syntax_theme', val);
            if (typeof Connector !== 'undefined') Connector.execute('CHANGE_SYNTAX_THEME', val);
        });
    }

    const toggleBtn = document.getElementById('btn-toggle-preview');
    const readerModalEl = document.getElementById('readerModal');
    const readerBox = document.getElementById('reader-modal-box');
    const readerPreview = document.getElementById('markdown-preview');
    const readerTitle = document.getElementById('reader-doc-title');

    if (toggleBtn && readerModalEl && readerBox) {
        const readerModal = new bootstrap.Modal(readerModalEl);
        const savedReaderBg = localStorage.getItem('unidoc_reader_bg') || 'warm';

        const applyReaderBg = (bgMode) => {
            readerBox.setAttribute('data-reader-bg', bgMode);
            localStorage.setItem('unidoc_reader_bg', bgMode);
            readerBox.querySelectorAll('.reader-bg-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.bg === bgMode);
            });
        };
        applyReaderBg(savedReaderBg);

        readerBox.querySelectorAll('.reader-bg-btn').forEach(btn => {
            btn.addEventListener('click', () => applyReaderBg(btn.dataset.bg));
        });

        toggleBtn.addEventListener('click', () => {
            const html = typeof Connector !== 'undefined' ? Connector.execute('TOGGLE_PREVIEW', true) : '';
            if (readerPreview) readerPreview.innerHTML = html || '<p class="text-muted">暂无内容</p>';
            if (readerTitle) {
                const fileName = AppState.currentFilePath ? AppState.currentFilePath.replace('notes/', '') : '首页速记预览';
                readerTitle.innerText = fileName;
            }
            readerModal.show();
        });
    }
}

async function initApp() {
    if (typeof TelemetryManager !== 'undefined') TelemetryManager.init();
    ThemeManager.init();
    setupNewFileLogic();
    setupRenameLogic();
    setupSidebarResizer();
    setupCommandPalette();
    setupFloatingQuickActions();

    TokenModal.init(async () => {
        if (typeof SettingsManager !== 'undefined') await SettingsManager.init();
        FileTree.load();
    });
    
    FileTree.init(handleFileSelected, handleDeleteFile, window.handleRenameFile);
    
    if (typeof EditorManager !== 'undefined') await EditorManager.init();
    if (typeof LinkEnhancer !== 'undefined') LinkEnhancer.init(EditorManager);
    if (typeof CodeEnhancer !== 'undefined') CodeEnhancer.init(EditorManager);
    if (typeof PixelRunner !== 'undefined') PixelRunner.init();
    if (typeof PixelSnow !== 'undefined') PixelSnow.init();
    if (typeof SyncManager !== 'undefined') await SyncManager.init();
    if (typeof Connector !== 'undefined') Connector.init(EditorManager);
    
    bindTypographyEvents();
    
    if (typeof CharPicker !== 'undefined') {
        CharPicker.init((char) => {
            if (typeof Connector !== 'undefined') Connector.execute('INSERT_TEXT', char);
        });
    }
    
    if (typeof ClipboardManager !== 'undefined') ClipboardManager.init(EditorManager);
    if (typeof ExportManager !== 'undefined') ExportManager.init();
    if (typeof GarbageCollector !== 'undefined') GarbageCollector.init();
    
    // Android + Gboard 虚拟键盘防黑块与防遮挡引擎
    if (window.visualViewport) {
        let rafId = null;
        const syncViewportWithKeyboard = () => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                const vv = window.visualViewport;
                document.documentElement.style.height = vv.height + 'px';
                document.body.style.height = vv.height + 'px';
                document.body.style.width = vv.width + 'px';

                if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0) {
                    window.scrollTo(0, 0);
                    document.documentElement.scrollTop = 0;
                    document.body.scrollTop = 0;
                }

                if (typeof EditorManager !== 'undefined' && EditorManager.activeBlock && EditorManager.hasFocus()) {
                    EditorManager.activeBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            });
        };
        window.visualViewport.addEventListener('resize', syncViewportWithKeyboard);
        window.visualViewport.addEventListener('scroll', syncViewportWithKeyboard);
        syncViewportWithKeyboard();
    }

    // 🌟 监听画布内容变更：若已打开文档则走 SyncManager 实时同步；若在首页未打开任何文档，则自动激活“新草稿 · 点击保存”状态！
    if (typeof EditorManager !== 'undefined') {
        EditorManager.onChange((latestContent) => {
            if (typeof PixelRunner !== 'undefined') PixelRunner.checkVisibility();
            if (typeof PixelSnow !== 'undefined') PixelSnow.checkState();
            if (AppState.currentFilePath) {
                if (typeof SyncManager !== 'undefined') {
                    SyncManager.onLocalEdit(latestContent);
                } else if (!AppState.isDirty) {
                    UI.setUnsaved();
                }
            } else {
                const hasText = (EditorManager.canvas?.textContent || '').trim().length > 0;
                const hasMedia = Boolean(EditorManager.canvas?.querySelector('img, video, iframe'));
                if (hasText || hasMedia) {
                    UI.setHomeDraftReady();
                } else {
                    UI.setSaved();
                }
            }
        });
    }

    document.getElementById('btn-save')?.addEventListener('click', saveCurrentFile);
    document.getElementById('btn-settings')?.addEventListener('click', (e) => {
        e.preventDefault();
        TokenModal.show();
    });

    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault(); 
            saveCurrentFile();
        }
    });

    window.addEventListener('beforeunload', (e) => {
        if (AppState.isDirty) {
            e.preventDefault();
            e.returnValue = '有未保存的修改，确定要离开吗？';
        }
    });

    if (!TokenManager.isConfigured()) {
        TokenModal.show();
    } else {
        if (typeof SettingsManager !== 'undefined') await SettingsManager.init();
        FileTree.load();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initApp();

    // 🛡️ [Patch-1] PWA 幽灵缓存防御：开发环境自毁与物理隔离
    if ('serviceWorker' in navigator) {
        const isLocalhost = Boolean(
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1' ||
            window.location.hostname === '[::1]'
        );

        if (isLocalhost) {
            navigator.serviceWorker.getRegistrations().then(function(registrations) {
                if (registrations.length > 0) {
                    for (let registration of registrations) {
                        registration.unregister();
                    }
                    console.warn('🚧 [Dev Mode] 已强制物理注销所有 PWA 幽灵缓存，确保代码 100% 实时生效！');
                }
            });
        } else {
            navigator.serviceWorker.register('sw.js').then(reg => {
                console.log('✅ PWA Service Worker 注册成功!', reg.scope);
                reg.update();
                reg.addEventListener('updatefound', () => {
                    const newWorker = reg.installing;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            UI.showGlobalLoader('🚀 探测到云端新引擎，正在执行热重载...');
                            setTimeout(() => window.location.reload(), 1500);
                        }
                    });
                });
            }).catch(err => console.error('❌ PWA 注册失败:', err));
        }
    }
});
// main.js - 核心调度指挥中心 (纯原生零依赖 v4.0) | @version v4.0.0-dev.3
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
        document.documentElement.setAttribute('data-theme', mode);
        document.documentElement.setAttribute('data-bs-theme', mode);
        localStorage.setItem('unidoc_theme_mode', mode);
        document.querySelectorAll('.theme-mode-btn').forEach(b => {
            b.classList.toggle('u-btn-primary', b.dataset.mode === mode);
        });
    },

    applyNavColor(colorClass) {
        const nav = document.getElementById('top-navbar');
        if (!nav) return;
        nav.classList.remove('bg-dark', 'bg-primary', 'bg-success');
        nav.classList.add(colorClass);
        localStorage.setItem('unidoc_nav_color', colorClass);
        document.querySelectorAll('.theme-nav-btn').forEach(b => {
            b.classList.toggle('active-swatch', b.dataset.color === colorClass);
        });
    }
};

const AppState = {
    currentFilePath: null,
    currentFileSha: null,
    isDirty: false,
    isSaving: false,
    hasUnsavedHomeDraft: false,
    pendingDraftContent: null,
    pendingSwitchTargetFile: null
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
            this.statusEl.innerHTML = '<i class="fa-solid fa-check-circle"></i><span>已完成同步</span>';
        }
        AppState.isDirty = false;
        AppState.hasUnsavedHomeDraft = false;
    },
    setUnsaved() {
        this.btnSaveEl?.classList.remove('is-synced', 'is-syncing', 'is-offline');
        this.btnSaveEl?.classList.add('is-dirty');
        if (this.barEl) this.barEl.style.width = '45%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-bolt"></i><span>45% 待同步</span>';
        }
        AppState.isDirty = true;
    },
    setHomeDraftReady() {
        this.btnSaveEl?.classList.remove('is-synced', 'is-syncing', 'is-offline');
        this.btnSaveEl?.classList.add('is-dirty');
        if (this.barEl) this.barEl.style.width = '50%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-file-circle-plus"></i><span>新草稿 · 保存</span>';
        }
        AppState.hasUnsavedHomeDraft = true;
        AppState.isDirty = true;
    },
    setSaving() {
        this.btnSaveEl?.classList.remove('is-synced', 'is-dirty', 'is-offline');
        this.btnSaveEl?.classList.add('is-syncing');
        if (this.barEl) this.barEl.style.width = '82%';
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-rotate fa-spin"></i><span>82% 同步中</span>';
        }
    },
    setLoading() {
        if (this.statusEl) {
            this.statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>加载中...</span>';
        }
    },
    showGlobalLoader(text = '处理中...') {
        const textEl = document.getElementById('global-loader-text');
        const loaderEl = document.getElementById('global-loader');
        if (textEl) textEl.innerText = text;
        loaderEl?.classList.remove('u-hidden', 'd-none');
    },
    hideGlobalLoader() {
        document.getElementById('global-loader')?.classList.add('u-hidden');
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
    if (!AppState.currentFilePath && AppState.hasUnsavedHomeDraft) {
        AppState.pendingSwitchTargetFile = file;
        UIKit.openModal('unsavedDraftModal');
        return;
    }

    UIKit.closeSidebar();
    const lang = getLanguageFromFileName(file.name);
    FileTree.setActive(file.path);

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

async function saveCurrentFile() {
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
// 新建文件 / 首页速记建档 / B容器输出建档
// ==========================================
function setupNewFileLogic() {
    const titleEl = document.getElementById('newFileModalTitle');
    const hintEl = document.getElementById('draft-save-hint');
    const filenameInput = document.getElementById('input-new-filename');
    const extSelect = document.getElementById('select-new-ext');

    const openBlankNewModal = () => {
        AppState.pendingDraftContent = null;
        if (titleEl) titleEl.innerText = '新建空白文档';
        hintEl?.classList.add('u-hidden');
        if (filenameInput) filenameInput.value = '';
        UIKit.openModal('newFileModal');
        setTimeout(() => filenameInput?.focus(), 120);
    };

    document.getElementById('btn-new-file-pc')?.addEventListener('click', openBlankNewModal);

    // 首页草稿 OR B容器重组内容 -> 统一唤起命名保存弹窗
    window.openNewFileModalWithDraft = (customHtml = null, customTitle = null) => {
        if (customHtml !== null) {
            AppState.pendingDraftContent = customHtml;
            if (titleEl) titleEl.innerText = '将编辑容器保存为新文档';
        } else {
            if (typeof EditorManager === 'undefined') return;
            AppState.pendingDraftContent = EditorManager.getContent();
            if (titleEl) titleEl.innerText = '保存首页速记为新文档';
        }

        hintEl?.classList.remove('u-hidden');

        const firstLineText = (customTitle || (EditorManager.canvas?.innerText || '').split('\n')[0] || '')
            .replace(/[\/\\:*?"<>|#]/g, '')
            .trim()
            .substring(0, 18);

        if (filenameInput) {
            filenameInput.value = firstLineText || `笔记_${new Date().toISOString().slice(5, 10)}`;
        }
        UIKit.openModal('newFileModal');
        setTimeout(() => {
            filenameInput?.focus();
            filenameInput?.select();
        }, 120);
    };

    document.getElementById('btn-confirm-new')?.addEventListener('click', async () => {
        let baseName = (filenameInput?.value || '').trim();
        if (!baseName) return Toast.show('请输入新文档的名称', 'error');

        baseName = baseName.replace(/[\/\\:*?"<>|]/g, '-');
        const ext = extSelect ? extSelect.value : '.md';
        const fileName = baseName + ext;
        const path = `notes/${fileName}`;

        const draftToSave = AppState.pendingDraftContent;
        AppState.pendingDraftContent = null;
        AppState.hasUnsavedHomeDraft = false;

        UIKit.closeModal('newFileModal');
        if (filenameInput) filenameInput.value = '';
        UI.showGlobalLoader('正在创建文档并同步至 GitHub 云端...');

        try {
            let initContent = '';
            if (draftToSave && draftToSave.trim().length > 0) {
                if (ext === '.md' || ext === '.html') {
                    initContent = draftToSave;
                } else {
                    const tmp = document.createElement('div');
                    tmp.innerHTML = draftToSave;
                    initContent = tmp.innerText || tmp.textContent || draftToSave;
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

            setTimeout(() => FileTree.load(), 3000);
        } catch (error) {
            Toast.show(`创建失败: ${error.message}`, 'error');
            UI.hideGlobalLoader();
        }
    });
}

function setupModalActions() {
    window.openInsertImageModal = () => {
        const urlInput = document.getElementById('input-external-img-url');
        const capInput = document.getElementById('input-external-img-caption');
        if (urlInput) urlInput.value = '';
        if (capInput) capInput.value = '';
        UIKit.openModal('insertImageModal');
    };

    document.getElementById('btn-modal-upload-local-img')?.addEventListener('click', () => {
        UIKit.closeModal('insertImageModal');
        if (typeof ClipboardManager !== 'undefined' && typeof ClipboardManager.openLocalImagePicker === 'function') {
            ClipboardManager.openLocalImagePicker();
        }
    });

    document.getElementById('btn-confirm-external-img')?.addEventListener('click', () => {
        const url = document.getElementById('input-external-img-url')?.value.trim();
        const cap = document.getElementById('input-external-img-caption')?.value.trim();
        if (!url) return Toast.show('请粘贴有效的外部图片链接 (URL)', 'warning');
        UIKit.closeModal('insertImageModal');
        if (typeof EditorManager !== 'undefined' && typeof EditorManager.insertExternalImageBlock === 'function') {
            EditorManager.insertExternalImageBlock(url, cap);
        }
    });

    document.getElementById('btn-draft-alert-save')?.addEventListener('click', () => {
        UIKit.closeModal('unsavedDraftModal');
        window.openNewFileModalWithDraft();
    });

    document.getElementById('btn-draft-alert-discard')?.addEventListener('click', () => {
        UIKit.closeModal('unsavedDraftModal');
        AppState.hasUnsavedHomeDraft = false;
        AppState.pendingDraftContent = null;
        AppState.isDirty = false;
        if (AppState.pendingSwitchTargetFile) {
            const target = AppState.pendingSwitchTargetFile;
            AppState.pendingSwitchTargetFile = null;
            handleFileSelected(target);
        }
    });

    // 系统菜单内点击任意导出/设置按钮后自动收起浮层
    document.querySelectorAll('#sys-menu-panel .u-menu-item').forEach(btn => {
        btn.addEventListener('click', () => UIKit.closeAllPopovers());
    });
}

function setupRenameLogic() {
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
        UIKit.openModal('renameFileModal');
    };

    document.getElementById('btn-confirm-rename')?.addEventListener('click', async () => {
        let newBaseName = document.getElementById('input-rename-filename').value.trim();
        if (!newBaseName) return Toast.show('文件名不能为空', 'error');
        newBaseName = newBaseName.replace(/[\/\\:*?"<>|]/g, '-');

        const oldPath = document.getElementById('input-rename-oldpath').value;
        const oldSha = document.getElementById('input-rename-sha').value;
        const ext = document.getElementById('input-rename-ext').innerText;
        const newName = newBaseName + ext;
        const newPath = `notes/${newName}`;

        if (oldPath === newPath) return UIKit.closeModal('renameFileModal');

        UIKit.closeModal('renameFileModal');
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
    if (savedWidth) sidebar.style.width = savedWidth + 'px';

    let isResizing = false, startX = 0, startWidth = 0;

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
        if (newWidth > 160 && newWidth < 600) sidebar.style.width = newWidth + 'px';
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

function bindTypographyEvents() {
    const fontSlider = document.getElementById('input-font-size');
    const fontDisplay = document.getElementById('font-size-display');
    const lineHeightSlider = document.getElementById('input-line-height');
    const lineHeightDisplay = document.getElementById('line-height-display');
    const fontFamilySelect = document.getElementById('input-font-family');
    const syntaxThemeSelect = document.getElementById('input-syntax-theme');

    if (fontSlider && fontDisplay && fontFamilySelect && syntaxThemeSelect) {
        const savedFontSize = localStorage.getItem('unidoc_font_size') || '15';
        const savedLineHeight = localStorage.getItem('unidoc_line_height') || '1.7';
        const savedFontFamily = localStorage.getItem('unidoc_font_family') || '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
        const savedSyntaxTheme = localStorage.getItem('unidoc_syntax_theme') || 'default';

        fontSlider.value = savedFontSize;
        fontDisplay.innerText = savedFontSize + 'px';
        if (lineHeightSlider && lineHeightDisplay) {
            lineHeightSlider.value = savedLineHeight;
            lineHeightDisplay.innerText = savedLineHeight;
        }
        fontFamilySelect.value = savedFontFamily;
        syntaxThemeSelect.value = savedSyntaxTheme;

        if (typeof Connector !== 'undefined') {
            Connector.execute('CHANGE_FONT_SIZE', savedFontSize);
            Connector.execute('CHANGE_LINE_HEIGHT', savedLineHeight);
            Connector.execute('CHANGE_FONT_FAMILY', savedFontFamily);
            Connector.execute('CHANGE_SYNTAX_THEME', savedSyntaxTheme);
        }

        fontSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            fontDisplay.innerText = val + 'px';
            localStorage.setItem('unidoc_font_size', val);
            Connector.execute('CHANGE_FONT_SIZE', val);
        });

        lineHeightSlider?.addEventListener('input', (e) => {
            const val = e.target.value;
            if (lineHeightDisplay) lineHeightDisplay.innerText = val;
            localStorage.setItem('unidoc_line_height', val);
            Connector.execute('CHANGE_LINE_HEIGHT', val);
        });

        fontFamilySelect.addEventListener('change', (e) => {
            localStorage.setItem('unidoc_font_family', e.target.value);
            Connector.execute('CHANGE_FONT_FAMILY', e.target.value);
        });

        syntaxThemeSelect.addEventListener('change', (e) => {
            localStorage.setItem('unidoc_syntax_theme', e.target.value);
            Connector.execute('CHANGE_SYNTAX_THEME', e.target.value);
        });

        // 🌟 编辑器自定义背景色（支持预设圆球 + 自由取色 + 自动亮度反色文字）
        const applyEditorBg = (hexColor) => {
        const root = document.documentElement;
        if (!hexColor) {
            root.style.removeProperty('--editor-custom-bg');
            root.style.removeProperty('--editor-custom-text');
            localStorage.removeItem('unidoc_editor_bg');
        } else {
            root.style.setProperty('--editor-custom-bg', hexColor);
            // YIQ 亮度公式自动判定深色字 / 浅色字
            const hex = hexColor.replace('#', '');
            const r = parseInt(hex.substr(0, 2), 16) || 255;
            const g = parseInt(hex.substr(2, 2), 16) || 255;
            const b = parseInt(hex.substr(4, 2), 16) || 255;
            const yiq = (r * 299 + g * 587 + b * 114) / 1000;
            root.style.setProperty('--editor-custom-text', yiq >= 135 ? '#1f2328' : '#e6edf3');
            localStorage.setItem('unidoc_editor_bg', hexColor);
        }
            document.querySelectorAll('.editor-bg-swatch').forEach(btn => {
            btn.classList.toggle('active-swatch', Boolean(hexColor && btn.dataset.bg?.toLowerCase() === hexColor.toLowerCase()));
        });
        const customWrap = document.getElementById('custom-editor-bg-wrap');
        if (hexColor && customWrap) customWrap.style.backgroundColor = hexColor;
    };

    const savedEditorBg = localStorage.getItem('unidoc_editor_bg');
    if (savedEditorBg) applyEditorBg(savedEditorBg);

    document.querySelectorAll('.editor-bg-swatch').forEach(btn => {
        btn.addEventListener('click', () => applyEditorBg(btn.dataset.bg));
    });
    document.getElementById('input-custom-editor-bg')?.addEventListener('input', (e) => {
        applyEditorBg(e.target.value);
    });
    document.getElementById('btn-reset-editor-bg')?.addEventListener('click', () => {
        applyEditorBg(null);
    });
    }

    const toggleBtn = document.getElementById('btn-toggle-preview');
    const readerBox = document.getElementById('reader-modal-box');
    const readerPreview = document.getElementById('markdown-preview');
    const readerTitle = document.getElementById('reader-doc-title');

    if (toggleBtn && readerBox) {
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
            if (readerPreview) readerPreview.innerHTML = html || '<p class="u-muted">暂无内容</p>';
            if (readerTitle) {
                readerTitle.innerText = AppState.currentFilePath
                    ? AppState.currentFilePath.replace('notes/', '')
                    : '首页速记预览';
            }
            UIKit.openModal('readerModal');
        });
    }
}

async function initApp() {
    ThemeManager.init();
    setupNewFileLogic();
    setupRenameLogic();
    setupSidebarResizer();
    setupModalActions();

    TokenModal.init(async () => {
        if (typeof SettingsManager !== 'undefined') await SettingsManager.init();
        FileTree.load();
    });

    FileTree.init(handleFileSelected, handleDeleteFile, window.handleRenameFile);

    if (typeof EditorManager !== 'undefined') await EditorManager.init();
    if (typeof SyncManager !== 'undefined') await SyncManager.init();
    if (typeof Connector !== 'undefined') Connector.init(EditorManager);
    if (typeof WorkbenchDrawer !== 'undefined') WorkbenchDrawer.init();

    bindTypographyEvents();

    if (typeof CharPicker !== 'undefined') {
        CharPicker.init((char) => {
            if (typeof Connector !== 'undefined') Connector.execute('INSERT_TEXT', char);
            UIKit.closeAllPopovers();
        });
    }

    if (typeof ClipboardManager !== 'undefined') ClipboardManager.init(EditorManager);
    if (typeof ExportManager !== 'undefined') ExportManager.init();
    if (typeof GarbageCollector !== 'undefined') GarbageCollector.init();

    // Android 虚拟键盘视口适配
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
                }
            });
        };
        window.visualViewport.addEventListener('resize', syncViewportWithKeyboard);
        window.visualViewport.addEventListener('scroll', syncViewportWithKeyboard);
        syncViewportWithKeyboard();
    }

    if (typeof EditorManager !== 'undefined') {
        EditorManager.onChange((latestContent) => {
            if (AppState.currentFilePath) {
                if (typeof SyncManager !== 'undefined') SyncManager.onLocalEdit(latestContent);
                else if (!AppState.isDirty) UI.setUnsaved();
            } else {
                const hasText = (EditorManager.canvas?.textContent || '').trim().length > 0;
                const hasMedia = Boolean(EditorManager.canvas?.querySelector('img, video, iframe'));
                if (hasText || hasMedia) UI.setHomeDraftReady();
                else UI.setSaved();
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

    if ('serviceWorker' in navigator) {
        const isLocalhost = Boolean(
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1' ||
            window.location.hostname === '[::1]'
        );

        if (isLocalhost) {
            navigator.serviceWorker.getRegistrations().then((regs) => {
                regs.forEach(r => r.unregister());
            });
        } else {
            navigator.serviceWorker.register('sw.js').then(reg => {
                reg.update();
                reg.addEventListener('updatefound', () => {
                    const newWorker = reg.installing;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            UI.showGlobalLoader('🚀 探测到云端新版本，正在重载...');
                            setTimeout(() => window.location.reload(), 1200);
                        }
                    });
                });
            }).catch(err => console.error('❌ PWA 注册失败:', err));
        }
    }
});
// toolbarManager.js - A区极致纯文本工具栏 (修饰能力全面移交B容器) | @version v4.1.0-dev.1
const ToolbarManager = {
    container: null,
    currentLayout: [],

    registry: {
        'UNDO': { icon: 'fa-rotate-left', title: '撤销 (Ctrl+Z)', showIn: ['all'] },
        'REDO': { icon: 'fa-rotate-right', title: '重做 (Ctrl+Y)', showIn: ['all'] },
        'TYPOGRAPHY': { icon: 'fa-text-height', title: '通用字体 / 字号 / 行距', panelId: 'typography-panel', showIn: ['all'] },
        'SANITIZE_FORMAT': { icon: 'fa-eraser', title: '清除选中文字的背景色/修饰，或清理多余空行', showIn: ['all'] },
        'EMOJI': { icon: 'fa-regular fa-face-smile', title: 'Emoji 面板', panelId: 'emoji-panel', showIn: ['markdown'] },
        'SYMBOL': { textIcon: 'Ω', title: '特殊符号面板', panelId: 'symbol-panel', showIn: ['markdown'] },
        'SNIPPETS': { icon: 'fa-book-bookmark', color: '#0d6efd', title: '自定义词库面板', panelId: 'snippets-menu', showIn: ['all'] },
        'SELECT_ALL': { icon: 'fa-object-group', title: '全选内容', showIn: ['all'] },
        'VIEW_CLIPBOARD': { icon: 'fa-clipboard-check', color: '#0dcaf0', title: '读取剪贴板', showIn: ['all'] },
        'GARBAGE_COLLECT': { icon: 'fa-recycle', color: '#dc3545', title: '清除无用图片', showIn: ['all'] },
        'SEND_TO_WORKBENCH': {
            icon: 'fa-file-import', color: '#0d6efd', text: '收入容器',
            title: '将选中纯文本或当前段落收入编辑容器', showIn: ['all']
        },
        'TOGGLE_WORKBENCH': {
            icon: 'fa-layer-group', text: '编辑容器', isPrimaryPill: true,
            title: '打开 / 关闭独立双态编辑容器', showIn: ['all']
        }
    },

    _defaultLayout() {
        return [
            'UNDO', 'REDO', '|',
            'TYPOGRAPHY', 'SANITIZE_FORMAT', '|',
            'EMOJI', 'SYMBOL', 'SNIPPETS', '|',
            'VIEW_CLIPBOARD', 'GARBAGE_COLLECT', '|',
            'SEND_TO_WORKBENCH', 'TOGGLE_WORKBENCH'
        ];
    },

    _sanitizeLayout(layoutArray) {
        const validSet = new Set(['|', ...Object.keys(this.registry)]);
        let cleaned = Array.isArray(layoutArray)
            ? layoutArray.filter(id => validSet.has(id))
            : this._defaultLayout();

        if (cleaned.filter(i => i !== '|').length === 0) cleaned = this._defaultLayout();
        if (!cleaned.includes('TYPOGRAPHY')) cleaned.unshift('TYPOGRAPHY', '|');
        if (!cleaned.includes('SANITIZE_FORMAT')) {
            const idx = cleaned.indexOf('TYPOGRAPHY');
            if (idx !== -1) cleaned.splice(idx + 1, 0, 'SANITIZE_FORMAT');
            else cleaned.unshift('SANITIZE_FORMAT');
        }
        if (!cleaned.includes('SEND_TO_WORKBENCH')) cleaned.push('|', 'SEND_TO_WORKBENCH');
        if (!cleaned.includes('TOGGLE_WORKBENCH')) cleaned.push('TOGGLE_WORKBENCH');
        return cleaned;
    },

    init(layoutArray) {
        this.container = document.getElementById('editor-toolbar-content');
        this.currentLayout = this._sanitizeLayout(layoutArray);

        if (typeof SettingsManager !== 'undefined' && SettingsManager.data) {
            SettingsManager.data.toolbarLayout = [...this.currentLayout];
        }

        this._initHorizontalScrollArrows();

        const btnSave = document.getElementById('btn-save-toolbar');
        if (btnSave) {
            btnSave.onclick = async () => {
                UIKit.closeModal('toolbarCustomizeModal');
                UI.showGlobalLoader('正在应用并同步工具栏配置...');
                try {
                    await SettingsManager.save();
                    setTimeout(() => {
                        this.render(typeof EditorManager !== 'undefined' ? EditorManager.currentLanguage : 'markdown');
                        UI.hideGlobalLoader();
                        Toast.show('工具栏已更新', 'success');
                    }, 300);
                } catch (err) {
                    UI.hideGlobalLoader();
                    Toast.show('配置同步失败', 'error');
                }
            };
        }
        this.render(typeof EditorManager !== 'undefined' ? EditorManager.currentLanguage : 'markdown');
    },

    updateWorkbenchBadge() {},

    _initHorizontalScrollArrows() {
        const scroller = document.getElementById('editor-toolbar-content');
        const btnLeft = document.getElementById('toolbar-scroll-left');
        const btnRight = document.getElementById('toolbar-scroll-right');
        if (!scroller || !btnLeft || !btnRight || scroller.dataset.scrollBound === 'true') return;
        scroller.dataset.scrollBound = 'true';

        btnLeft.addEventListener('click', () => scroller.scrollBy({ left: -160, behavior: 'smooth' }));
        btnRight.addEventListener('click', () => scroller.scrollBy({ left: 160, behavior: 'smooth' }));
        scroller.addEventListener('scroll', () => this._updateScrollArrows(), { passive: true });
        window.addEventListener('resize', () => this._updateScrollArrows());
    },

    _updateScrollArrows() {
        const scroller = document.getElementById('editor-toolbar-content');
        const btnLeft = document.getElementById('toolbar-scroll-left');
        const btnRight = document.getElementById('toolbar-scroll-right');
        if (!scroller || !btnLeft || !btnRight) return;

        const maxScroll = scroller.scrollWidth - scroller.clientWidth;
        if (maxScroll <= 4) {
            btnLeft.classList.add('u-hidden');
            btnRight.classList.add('u-hidden');
            return;
        }
        btnLeft.classList.toggle('u-hidden', scroller.scrollLeft <= 2);
        btnRight.classList.toggle('u-hidden', scroller.scrollLeft >= maxScroll - 2);
    },

    updateForLanguage(lang) {
        this.render(lang);
    },

    openCustomizeModal() {
        const list = document.getElementById('toolbar-customize-list');
        if (!list) return;
        list.innerHTML = '';

        if (typeof SettingsManager !== 'undefined' && SettingsManager.data) {
            SettingsManager.data.toolbarLayout = this._sanitizeLayout(SettingsManager.data.toolbarLayout);
        }
        const layoutRef = (typeof SettingsManager !== 'undefined' && SettingsManager.data)
            ? SettingsManager.data.toolbarLayout
            : this.currentLayout;

        Object.keys(this.registry).forEach(id => {
            const tool = this.registry[id];
            const isChecked = layoutRef.includes(id) ? 'checked' : '';
            const li = document.createElement('li');
            li.className = 'u-between';
            li.style.cssText = 'padding:10px 14px;border-bottom:1px solid var(--border);';

            const iconHtml = tool.textIcon
                ? `<span class="u-bold" style="display:inline-block;width:22px;text-align:center;">${tool.textIcon}</span>`
                : `<i class="${tool.icon.includes('fa-regular') ? tool.icon : 'fa-solid ' + tool.icon}" style="width:22px;text-align:center;color:${tool.color || 'var(--text-muted)'};"></i>`;

            li.innerHTML = `
                <div class="u-row">${iconHtml}<span class="u-bold">${tool.title}</span></div>
                <input type="checkbox" class="toolbar-switch" data-id="${id}" ${isChecked} style="width:18px;height:18px;accent-color:var(--primary);cursor:pointer;">
            `;
            list.appendChild(li);
        });

        list.querySelectorAll('.toolbar-switch').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const id = e.target.dataset.id;
                if (e.target.checked) {
                    if (!layoutRef.includes(id)) layoutRef.push(id);
                } else {
                    const idx = layoutRef.indexOf(id);
                    if (idx > -1) layoutRef.splice(idx, 1);
                }
                this.currentLayout = [...layoutRef];
            });
        });

        UIKit.openModal('toolbarCustomizeModal');
    },

    render(currentLang = 'markdown') {
        this.container = document.getElementById('editor-toolbar-content');
        if (!this.container) return;

        UIKit.closeAllPopovers();
        this.container.innerHTML = '';

        const visibleItems = this.currentLayout.filter(item => {
            if (item === '|') return true;
            const conf = this.registry[item];
            return conf && (conf.showIn.includes('all') || conf.showIn.includes(currentLang));
        });

        const cleanedItems = [];
        for (const item of visibleItems) {
            if (item === '|' && (cleanedItems.length === 0 || cleanedItems[cleanedItems.length - 1] === '|')) continue;
            cleanedItems.push(item);
        }
        if (cleanedItems[cleanedItems.length - 1] === '|') cleanedItems.pop();

        cleanedItems.forEach(item => {
            if (item === '|') {
                const sep = document.createElement('span');
                sep.className = 'u-vdivider';
                this.container.appendChild(sep);
                return;
            }

            const conf = this.registry[item];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = conf.isPrimaryPill ? 'u-btn u-btn-primary u-btn-pill' : 'u-btn u-btn-ghost';
            btn.title = conf.title;
            btn.dataset.action = item;

            let html = '';
            if (conf.textIcon) {
                html += `<span class="u-bold">${conf.textIcon}</span>`;
            } else if (conf.icon) {
                const cls = conf.icon.includes('fa-regular') ? conf.icon : `fa-solid ${conf.icon}`;
                const colorStyle = (!conf.isPrimaryPill && conf.color) ? `style="color:${conf.color};"` : '';
                html += `<i class="${cls}" ${colorStyle}></i>`;
            }
            if (conf.text) html += `<span>${conf.text}</span>`;
            btn.innerHTML = html;

            btn.addEventListener('pointerdown', (e) => {
                if (typeof EditorManager !== 'undefined' && typeof EditorManager._saveCurrentRange === 'function') {
                    EditorManager._saveCurrentRange();
                }
                if (e.pointerType === 'mouse') e.preventDefault();
            });

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                if (conf.panelId) {
                    UIKit.togglePopover(btn, conf.panelId);
                } else if (typeof Connector !== 'undefined') {
                    Connector.execute(item);
                }
            });

            this.container.appendChild(btn);
        });

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'u-btn u-btn-ghost';
        addBtn.style.color = 'var(--success)';
        addBtn.title = '自定义工具栏';
        addBtn.innerHTML = '<i class="fa-solid fa-plus"></i>';
        addBtn.addEventListener('click', () => Connector.execute('CUSTOMIZE_TOOLBAR'));
        this.container.appendChild(addBtn);

        requestAnimationFrame(() => this._updateScrollArrows());
    }
};
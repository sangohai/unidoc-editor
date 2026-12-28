// toolbarManager.js - 数据驱动的工具栏装配流水线 (v2.5.4 荧光笔回归顶部工具栏安全区版)
const ToolbarManager = {
    container: null,
    currentLayout: [],
    
    registry: {
        'UNDO': { icon: 'fa-rotate-left', title: '撤销 (Ctrl+Z)', showIn: ['all'] },
        'REDO': { icon: 'fa-rotate-right', title: '重做 (Ctrl+Y)', showIn: ['all'] },
        'FORMAT_BOLD': { icon: 'fa-bold', title: '加粗选中文字 <strong>', showIn: ['markdown'] },
        'FORMAT_ITALIC': { icon: 'fa-italic', title: '斜体选中文字 <em>', showIn: ['markdown'] },
        'FORMAT_LINK': { icon: 'fa-link', title: '插入超链接 <a>', showIn: ['markdown'] },
        'FORMAT_IMAGE': { icon: 'fa-regular fa-image', title: '插入图片 <figure>', showIn: ['markdown'] },
        'INSERT_CODE_BLOCK': { icon: 'fa-code', color: 'text-success', title: '插入独立代码 / Mermaid 编辑窗口', showIn: ['markdown'] },
        'FOLD_ALL': { icon: 'fa-compress', color: 'text-primary', title: '折叠全部 <details>', showIn: ['markdown'] },
        'UNFOLD_ALL': { icon: 'fa-expand', color: 'text-primary', title: '展开全部 <details>', showIn: ['markdown'] },
        'FORMAT_DOCUMENT': { icon: 'fa-wand-magic-sparkles', title: '原生排版', text: '原生排版', showIn: ['json', 'yaml'] },
        'SELECT_ALL': { icon: 'fa-object-group', title: '全选', showIn: ['all'] },
        'TOGGLE_MULTI_SELECT': { icon: 'fa-list-check', color: 'text-primary', title: '多选 / 批量删除 Block 块', showIn: ['markdown'] },
        'SANITIZE_FORMAT': { icon: 'fa-eraser', title: '清洗无效空行与冗余格式', showIn: ['all'] },
        'MERGE_ALL_BLOCKS': { icon: 'fa-layer-group', color: 'text-info', title: '一键将所有文字块合并为一个块', showIn: ['markdown'] },
        'GARBAGE_COLLECT': { icon: 'fa-recycle', color: 'text-danger', title: '清理无用图片', showIn: ['all'] },
        'VIEW_CLIPBOARD': { icon: 'fa-clipboard-check', color: 'text-info', title: '查看剪贴板', showIn: ['all'] },
        'COMMAND_PALETTE': { icon: 'fa-bolt', color: 'text-warning', title: '命令控制台', showIn: ['all'] }
    },

    complexComponents: {
        'FORMAT_MARK': { id: 'tool-mark', icon: 'fa-highlighter', color: 'text-warning', title: '荧光笔高亮 <mark>', showIn: ['markdown'] },
        'EMOJI': { id: 'tool-emoji', icon: 'fa-face-smile', title: '表情面板', showIn: ['markdown'] },
        'SYMBOL': { id: 'tool-symbol', textIcon: 'Ω', title: '特殊符号', showIn: ['markdown'] },
        'TYPOGRAPHY': { id: 'tool-typography', icon: 'fa-text-height', title: '阅读排版设置', showIn: ['all'] },
        'SNIPPETS': { id: 'tool-snippets', icon: 'fa-book-bookmark', title: '自定义词库', showIn: ['all'] }
    },

    _sanitizeLayout(layoutArray) {
        const deprecatedBlockTools = ['FORMAT_H1', 'FORMAT_H2', 'FORMAT_H3', 'FORMAT_DETAILS', 'FORMAT_BLOCKQUOTE', 'FORMAT_CODE'];
        let cleaned = Array.isArray(layoutArray)
            ? layoutArray.filter(id => !deprecatedBlockTools.includes(id))
            : ['UNDO', 'REDO', '|', 'FORMAT_BOLD', 'FORMAT_ITALIC', 'FORMAT_MARK', 'FORMAT_LINK', 'FORMAT_IMAGE', '|', 'FOLD_ALL', 'UNFOLD_ALL', '|', 'EMOJI', 'SYMBOL', 'TYPOGRAPHY', 'SNIPPETS', '|', 'SANITIZE_FORMAT', 'COMMAND_PALETTE'];

        if (!cleaned.includes('FORMAT_MARK')) {
            const idx = cleaned.indexOf('FORMAT_ITALIC');
            if (idx !== -1) cleaned.splice(idx + 1, 0, 'FORMAT_MARK');
            else cleaned.push('FORMAT_MARK');
        }   
        if (!cleaned.includes('INSERT_CODE_BLOCK')) {
            const idx = cleaned.indexOf('FORMAT_IMAGE');
            if (idx !== -1) cleaned.splice(idx + 1, 0, 'INSERT_CODE_BLOCK');
            else cleaned.push('INSERT_CODE_BLOCK');
        }
        if (!cleaned.includes('MERGE_ALL_BLOCKS')) {
            const idx = cleaned.indexOf('SANITIZE_FORMAT');
            if (idx !== -1) cleaned.splice(idx + 1, 0, 'MERGE_ALL_BLOCKS');
            else cleaned.push('MERGE_ALL_BLOCKS');
        }
        if (!cleaned.includes('TOGGLE_MULTI_SELECT')) {
            const idx = cleaned.indexOf('SELECT_ALL');
            if (idx !== -1) cleaned.splice(idx + 1, 0, 'TOGGLE_MULTI_SELECT');
            else cleaned.push('TOGGLE_MULTI_SELECT');
        }
            return cleaned;
    },

    init(layoutArray) {
        this.container = document.getElementById('editor-toolbar-content');
        this.currentLayout = this._sanitizeLayout(layoutArray);

        if (typeof SettingsManager !== 'undefined' && SettingsManager.data) {
            SettingsManager.data.toolbarLayout = [...this.currentLayout];
        }

        this._bindMarkColorPickerEvents();
        this._initHorizontalScrollArrows();
        
        const btnSave = document.getElementById('btn-save-toolbar');
        if (btnSave) {
            btnSave.onclick = async () => {
                const modal = bootstrap.Modal.getInstance(document.getElementById('toolbarCustomizeModal'));
                if (modal) modal.hide();

                UI.showGlobalLoader('正在应用并同步工具栏配置...');
                try {
                    await SettingsManager.save();
                    setTimeout(() => {
                        this.render(typeof EditorManager !== 'undefined' ? EditorManager.currentLanguage : 'markdown');
                        UI.hideGlobalLoader();
                        Toast.show('工具栏已更新', 'success');
                    }, 600);
                } catch (err) {
                    UI.hideGlobalLoader();
                    Toast.show('配置同步失败', 'error');
                }
            };
        }
        this.render(typeof EditorManager !== 'undefined' ? EditorManager.currentLanguage : 'markdown'); 
    },

    // 🌟 v2.6.0 顶部工具栏荧光笔调色盘：全圆形颜色预览同步 + 主动驱散移动端 Android 系统遮挡菜单
    _bindMarkColorPickerEvents() {
        const toolMarkWrap = document.getElementById('tool-mark');
        const panel = document.getElementById('mark-color-panel');
        if (!panel || panel.dataset.bound === 'true') return;
        panel.dataset.bound = 'true';

        const selectedPreviewCircle = document.getElementById('mark-selected-preview-circle');
        const customCircleWrap = document.getElementById('custom-color-circle-wrap');
        const toolbarDot = document.getElementById('toolbar-mark-current-dot');

        // 统一更新所有圆形颜色预览指示器
        const syncCirclePreviews = (color, isFromCustom = false) => {
            if (selectedPreviewCircle) selectedPreviewCircle.style.backgroundColor = color;
            if (toolbarDot) toolbarDot.style.backgroundColor = color;
            if (isFromCustom && customCircleWrap) {
                customCircleWrap.style.backgroundColor = color;
            }
            panel.querySelectorAll('.mark-swatch-btn').forEach(b => {
                b.classList.toggle('active-swatch', b.dataset.color?.toLowerCase() === color.toLowerCase());
            });
        };

        toolMarkWrap?.addEventListener('pointerdown', () => {
            if (typeof EditorManager !== 'undefined' && typeof EditorManager.lockSelectionAndDismissNativeMenu === 'function') {
                EditorManager.lockSelectionAndDismissNativeMenu();
            }
        }, true);

        panel.addEventListener('pointerdown', (e) => {
            if (e.target.tagName.toLowerCase() !== 'input') {
                e.preventDefault();
            }
        });

        panel.querySelectorAll('.mark-swatch-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const color = btn.dataset.color;
                syncCirclePreviews(color, false);
                if (typeof EditorManager !== 'undefined' && typeof EditorManager.applyHighlightColor === 'function') {
                    EditorManager.applyHighlightColor(color);
                }
                const dropdownBtn = toolMarkWrap?.querySelector('[data-bs-toggle="dropdown"]');
                if (dropdownBtn) bootstrap.Dropdown.getInstance(dropdownBtn)?.hide();
            });
        });

        // 自定义颜色拾取器：选色时实时把圆形预览球与已选颜色球同步变色
        const customInput = document.getElementById('input-custom-mark-color');
        customInput?.addEventListener('input', (e) => {
            const color = e.target.value;
            syncCirclePreviews(color, true);
            if (typeof EditorManager !== 'undefined' && typeof EditorManager.applyHighlightColor === 'function') {
                EditorManager.applyHighlightColor(color);
            }
        });

        customInput?.addEventListener('change', () => {
            const dropdownBtn = toolMarkWrap?.querySelector('[data-bs-toggle="dropdown"]');
            if (dropdownBtn) bootstrap.Dropdown.getInstance(dropdownBtn)?.hide();
        });

        document.getElementById('btn-clear-mark')?.addEventListener('click', (e) => {
            e.preventDefault();
            if (typeof EditorManager !== 'undefined' && typeof EditorManager.applyHighlightColor === 'function') {
                EditorManager.applyHighlightColor(null);
            }
            const dropdownBtn = toolMarkWrap?.querySelector('[data-bs-toggle="dropdown"]');
            if (dropdownBtn) bootstrap.Dropdown.getInstance(dropdownBtn)?.hide();
        });
    },

    // 🌟 v2.8.3 单行横向滑动工具栏 < > 箭头智能显隐与点击滑动
    _initHorizontalScrollArrows() {
        const scroller = document.getElementById('editor-toolbar-content');
        const btnLeft = document.getElementById('toolbar-scroll-left');
        const btnRight = document.getElementById('toolbar-scroll-right');
        if (!scroller || !btnLeft || !btnRight || scroller.dataset.scrollBound === 'true') return;
        scroller.dataset.scrollBound = 'true';

        btnLeft.addEventListener('click', (e) => {
            e.preventDefault();
            scroller.scrollBy({ left: -160, behavior: 'smooth' });
        });
        btnRight.addEventListener('click', (e) => {
            e.preventDefault();
            scroller.scrollBy({ left: 160, behavior: 'smooth' });
        });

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
            btnLeft.classList.add('d-none');
            btnRight.classList.add('d-none');
            return;
        }
        btnLeft.classList.toggle('d-none', scroller.scrollLeft <= 2);
        btnRight.classList.toggle('d-none', scroller.scrollLeft >= maxScroll - 2);
    },

    updateForLanguage(lang) {
        this.render(lang);
    },

    getAllTools() {
        const tools = [];
        Object.keys(this.registry).forEach(k => tools.push({ id: k, ...this.registry[k] }));
        Object.keys(this.complexComponents).forEach(k => tools.push({ id: k, ...this.complexComponents[k] }));
        return tools;
    },

    openCustomizeModal() {
        const modal = new bootstrap.Modal(document.getElementById('toolbarCustomizeModal'));
        const list = document.getElementById('toolbar-customize-list');
        list.innerHTML = '';
        
        if (typeof SettingsManager !== 'undefined' && SettingsManager.data) {
            SettingsManager.data.toolbarLayout = this._sanitizeLayout(SettingsManager.data.toolbarLayout);
        }
        const layoutRef = (typeof SettingsManager !== 'undefined' && SettingsManager.data)
            ? SettingsManager.data.toolbarLayout
            : this.currentLayout;

        const allTools = this.getAllTools();
        
        allTools.forEach(tool => {
            const isChecked = layoutRef.includes(tool.id) ? 'checked' : '';
            const li = document.createElement('li');
            li.className = 'list-group-item d-flex justify-content-between align-items-center py-3';
            
            const iconHTML = tool.textIcon 
                ? `<span class="fw-bold fs-5 ${tool.color || 'text-secondary'} me-3" style="display:inline-block; width: 24px; text-align: center;">${tool.textIcon}</span>`
                : `<i class="fa-solid ${tool.icon} ${tool.color || 'text-secondary'} me-3 fs-5" style="width: 24px; text-align: center;"></i>`;

            li.innerHTML = `
                <div>
                    ${iconHTML}
                    <span class="fs-6 fw-bold">${tool.title}</span>
                </div>
                <div class="form-check form-switch fs-5 mb-0">
                    <input class="form-check-input toolbar-switch" type="checkbox" data-id="${tool.id}" ${isChecked}>
                </div>
            `;
            list.appendChild(li);
        });
        
        list.querySelectorAll('.toolbar-switch').forEach(checkbox => {
            checkbox.addEventListener('change', (e) => {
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
        
        modal.show();
    },

    render(currentLang = 'markdown') {
        this.container = document.getElementById('editor-toolbar-content');
        if (!this.container) return;
        
        const pool = document.getElementById('toolbar-components-pool');
        if (pool) {
            Object.values(this.complexComponents).forEach(conf => {
                const el = document.getElementById(conf.id);
                if (el && el.parentNode === this.container) {
                    el.classList.add('d-none');
                    pool.appendChild(el);
                }
            });
        }

        this.container.innerHTML = ''; 

        let visibleItems = [];
        this.currentLayout.forEach(item => {
            if (item === '|') {
                visibleItems.push('|');
            } else if (this.complexComponents[item]) {
                if (this.complexComponents[item].showIn.includes('all') || this.complexComponents[item].showIn.includes(currentLang)) {
                    visibleItems.push(item);
                }
            } else if (this.registry[item]) {
                if (this.registry[item].showIn.includes('all') || this.registry[item].showIn.includes(currentLang)) {
                    visibleItems.push(item);
                }
            }
        });

        let cleanedItems = [];
        for (let i = 0; i < visibleItems.length; i++) {
            if (visibleItems[i] === '|') {
                if (cleanedItems.length === 0 || cleanedItems[cleanedItems.length - 1] === '|') continue;
            }
            cleanedItems.push(visibleItems[i]);
        }
        if (cleanedItems.length > 0 && cleanedItems[cleanedItems.length - 1] === '|') {
            cleanedItems.pop();
        }

        cleanedItems.forEach(item => {
            if (item === '|') {
                const divider = document.createElement('span');
                divider.className = 'border-end mx-1 my-1';
                divider.style.height = '20px';
                this.container.appendChild(divider);
            } 
            else if (this.complexComponents[item]) {
                const el = document.getElementById(this.complexComponents[item].id);
                if (el) {
                    el.classList.remove('d-none');
                    this.container.appendChild(el);
                }
            } 
            else if (this.registry[item]) {
                const conf = this.registry[item];
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn btn-sm btn-outline-secondary border-0 py-0 px-2 my-1';
                btn.title = conf.title;
                btn.dataset.action = item;

                let innerHTML = `<i class="fa-solid ${conf.icon} ${conf.color || ''}"></i>`;
                if (conf.text) innerHTML += `<span class="ms-1" style="font-size: 13px;">${conf.text}</span>`;
                btn.innerHTML = innerHTML;

                btn.addEventListener('mousedown', (e) => e.preventDefault());
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (typeof Connector !== 'undefined') Connector.execute(item);
                });

                this.container.appendChild(btn);
            }
        });

        const customizeGroup = document.createElement('div');
        customizeGroup.className = 'ms-2 d-flex align-items-center border-start ps-2 flex-shrink-0 my-1';
        customizeGroup.innerHTML = `
            <button type="button" class="btn btn-sm btn-outline-success border-0 py-0 px-2" data-action="CUSTOMIZE_TOOLBAR" title="自定义工具栏">
                <i class="fa-solid fa-plus"></i>
            </button>
        `;
        
        customizeGroup.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                if (typeof Connector !== 'undefined') Connector.execute('CUSTOMIZE_TOOLBAR');
            });
        });

        this.container.appendChild(customizeGroup);
        requestAnimationFrame(() => this._updateScrollArrows());
    }
};
// uiKit.js - 纯原生零依赖 UI 底座 (HTML5 <dialog> + Top-Layer Popover + 移动端抽屉) | @version v4.0.0-dev.1
const UIKit = {
    _activePopover: null,
    _activeTrigger: null,
    _boundGlobal: false,

    init() {
        if (this._boundGlobal) return;
        this._boundGlobal = true;

        // 点击空白处自动关闭当前浮层面板
        document.addEventListener('pointerdown', (e) => {
            if (!this._activePopover) return;
            if (this._activePopover.contains(e.target)) return;
            if (this._activeTrigger && this._activeTrigger.contains(e.target)) return;
            this.closeAllPopovers();
        });

        // Esc 键关闭浮层或移动端侧边栏
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeAllPopovers();
                this.closeSidebar();
            }
        });

        // 仅在屏幕宽度变化（横竖屏切换）时收起浮层，防止手机虚拟键盘弹起/收起误杀面板！
        let lastWinWidth = window.innerWidth;
        window.addEventListener('resize', () => {
            if (window.innerWidth !== lastWinWidth) {
                lastWinWidth = window.innerWidth;
                this.closeAllPopovers();
            }
        });

        // 原生 <dialog> 点击遮罩关闭（除非声明 data-static="true"）
        document.addEventListener('click', (e) => {
            const dialog = e.target;
            if (dialog && dialog.tagName === 'DIALOG' && dialog.open) {
                if (dialog.dataset.static === 'true') return;
                const rect = dialog.getBoundingClientRect();
                const inDialog = (
                    e.clientX >= rect.left && e.clientX <= rect.right &&
                    e.clientY >= rect.top && e.clientY <= rect.bottom
                );
                if (!inDialog) dialog.close();
            }
        });

        // 移动端侧边栏遮罩点击关闭
        document.getElementById('sidebar-backdrop')?.addEventListener('click', () => this.closeSidebar());
    },

    // ================= 1. 原生 <dialog> 弹窗 =================
    openModal(idOrEl) {
        const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
        if (!el) return;
        this.closeAllPopovers();
        if (el.tagName === 'DIALOG') {
            if (!el.open) el.showModal();
        } else {
            el.classList.remove('u-hidden', 'd-none');
        }
    },

    closeModal(idOrEl) {
        const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
        if (!el) return;
        if (el.tagName === 'DIALOG') {
            if (el.open) el.close();
        } else {
            el.classList.add('u-hidden');
        }
    },

    // ================= 2. 视口 Top-Layer 浮层面板 (彻底杜绝任何遮挡与裁切) =================
    togglePopover(triggerEl, panelIdOrEl, opts = {}) {
        const panel = typeof panelIdOrEl === 'string' ? document.getElementById(panelIdOrEl) : panelIdOrEl;
        if (!triggerEl || !panel) return;

        if (this._activePopover === panel) {
            this.closeAllPopovers();
            return;
        }
        this.closeAllPopovers();

        // 物理挂到 body 最顶层，彻底摆脱工具栏 overflow 裁切
        if (panel.parentNode !== document.body) {
            document.body.appendChild(panel);
        }

        panel.classList.add('is-open');
        panel.classList.remove('u-hidden', 'd-none');

        const rect = triggerEl.getBoundingClientRect();
        const panelW = panel.offsetWidth || 250;
        const margin = 8;

        let left = opts.align === 'right' ? (rect.right - panelW) : rect.left;
        left = Math.max(margin, Math.min(left, window.innerWidth - panelW - margin));
        const top = Math.round(rect.bottom + 6);
        const maxH = Math.max(160, window.innerHeight - top - 12);

        panel.style.top = `${top}px`;
        panel.style.left = `${Math.round(left)}px`;
        panel.style.maxHeight = `${maxH}px`;

        this._activePopover = panel;
        this._activeTrigger = triggerEl;
    },

    closeAllPopovers() {
        if (this._activePopover) {
            this._activePopover.classList.remove('is-open');
            this._activePopover.classList.add('u-hidden');
            this._activePopover = null;
            this._activeTrigger = null;
        }
    },

    // ================= 3. 移动端左侧目录抽屉 =================
    toggleSidebar(forceState = null) {
        const sidebar = document.getElementById('sidebarOffcanvas');
        const backdrop = document.getElementById('sidebar-backdrop');
        if (!sidebar) return;
        const next = forceState !== null ? Boolean(forceState) : !sidebar.classList.contains('is-open');
        sidebar.classList.toggle('is-open', next);
        backdrop?.classList.toggle('is-open', next);
    },

    closeSidebar() {
        this.toggleSidebar(false);
    }
};

// 🛡️ 平滑过渡兼容桥：在老小模块尚未逐一替换前，自动将 bootstrap.Modal / Offcanvas 映射到原生 UIKit，保证零报错
window.bootstrap = window.bootstrap || {
    Modal: class NativeModalShim {
        constructor(el) { this.el = el; }
        show() { UIKit.openModal(this.el); }
        hide() { UIKit.closeModal(this.el); }
        static getInstance(el) { return el ? new this(el) : null; }
        static getOrCreateInstance(el) { return el ? new this(el) : null; }
    },
    Offcanvas: class NativeOffcanvasShim {
        constructor(el) { this.el = el; }
        show() { UIKit.toggleSidebar(true); }
        hide() { UIKit.closeSidebar(); }
        static getInstance(el) { return el ? new this(el) : null; }
    },
    Dropdown: class NativeDropdownShim {
        hide() { UIKit.closeAllPopovers(); }
        static getInstance() { return new this(); }
    }
};

document.addEventListener('DOMContentLoaded', () => UIKit.init());
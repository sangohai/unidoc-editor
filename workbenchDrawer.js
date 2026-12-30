// workbenchDrawer.js - B部分：独立纯原生块级重组容器 (PC自由拖拽分屏 / 手机纯全屏) | @version v4.0.0-dev.4.4
const WorkbenchDrawer = {
    STORAGE_KEY: 'unidoc_workbench_blocks_v1',
    WIDTH_KEY: 'unidoc_wb_width',
    drawerEl: null,
    blocks: [],
    activeId: null,
    isOpen: false,
    savedRange: null,
    lastNonEmptyRange: null,

    init() {
        this.drawerEl = document.getElementById('workbench-drawer');
        if (!this.drawerEl) return;

        this._loadFromCache();
        this._renderShell();
        this._createMarkColorPanel();
        this._initResizer();
        this._bindGlobalSelectionTracker();
        this._renderBlocks();
        this._hideToolbarBadge();
    },

    getCount() {
        return 0; // 已取消块数量角标提示
    },

    toggle(forceState = null) {
        if (!this.drawerEl) return;
        const next = forceState !== null ? Boolean(forceState) : !this.isOpen;
        this.isOpen = next;
        this.drawerEl.classList.toggle('u-hidden', !next);

        if (next) {
            UIKit.closeAllPopovers();
            this._applyResponsiveWidth();
            this._renderBlocks();
        }
    },

    _applyResponsiveWidth() {
        if (!this.drawerEl) return;
        if (window.innerWidth < 768) {
            this.drawerEl.style.width = '';
        } else {
            const savedW = parseInt(localStorage.getItem(this.WIDTH_KEY) || '450', 10);
            const maxW = Math.round(window.innerWidth * 0.78);
            this.drawerEl.style.width = Math.max(300, Math.min(maxW, savedW)) + 'px';
        }
    },

    // 从 A 部分一键收入选中文字或当前段落
    captureFromEditor(customPayload = null) {
        const data = customPayload || (typeof EditorManager !== 'undefined' && typeof EditorManager.getSelectionForWorkbench === 'function'
            ? EditorManager.getSelectionForWorkbench()
            : null);

        if (!data || (!data.text && !data.html)) {
            return Toast.show('请先在左侧文章中选中文字，或将光标放在要收集的段落里', 'warning');
        }

        const cleanHtml = this._sanitizeInlineHtml(data.html || this._escapeHtml(data.text).replace(/\n/g, '<br>'));
        const newBlock = {
            id: this._genId(),
            tag: 'p',
            html: cleanHtml,
            source: data.sourceDoc || '手工录入',
            checked: false
        };
        this.blocks.push(newBlock);
        this.activeId = newBlock.id;
        this._saveToCache();

        if (!this.isOpen) this.toggle(true);
        else this._renderBlocks();

        this._scrollToBottom();
        Toast.show(`📥 已收入编辑容器（来源：${newBlock.source}）`, 'success');
    },

    // ================= 块级核心操控 =================
    addEmptyBlock() {
        const newBlock = { id: this._genId(), tag: 'p', html: '', source: '新建块', checked: false };
        const idx = this._getActiveIndex();
        if (idx >= 0) this.blocks.splice(idx + 1, 0, newBlock);
        else this.blocks.push(newBlock);

        this.activeId = newBlock.id;
        this._saveToCache();
        this._renderBlocks();
        this._focusCardEditor(newBlock.id, true);
    },

    deleteActiveBlock() {
        const idx = this._getActiveIndex();
        if (idx < 0) return Toast.show('请先点击选中一个块', 'info');
        this.blocks.splice(idx, 1);
        this.activeId = this.blocks[Math.max(0, idx - 1)]?.id || null;
        this._saveToCache();
        this._renderBlocks();
    },

    deleteCheckedBlocks() {
        const checkedCount = this.blocks.filter(b => b.checked).length;
        if (checkedCount === 0) return Toast.show('请先勾选左侧复选框再批量删除', 'info');
        if (!confirm(`确定要删除已勾选的 ${checkedCount} 个内容块吗？`)) return;
        this.blocks = this.blocks.filter(b => !b.checked);
        if (!this.blocks.some(b => b.id === this.activeId)) {
            this.activeId = this.blocks[0]?.id || null;
        }
        this._saveToCache();
        this._renderBlocks();
        Toast.show(`🗑️ 已删除 ${checkedCount} 个块`, 'success');
    },

    clearAllBlocks() {
        if (this.blocks.length === 0) return;
        if (!confirm(`确定要清空容器内的全部内容吗？\n(不会影响任何原文档)`)) return;
        this.blocks = [];
        this.activeId = null;
        this._saveToCache();
        this._renderBlocks();
        Toast.show('🧹 编辑容器已清空', 'info');
    },

    moveActiveBlock(delta) {
        const idx = this._getActiveIndex();
        if (idx < 0) return Toast.show('请先点击选中一个块', 'info');
        const targetIdx = idx + delta;
        if (targetIdx < 0 || targetIdx >= this.blocks.length) return;
        const [item] = this.blocks.splice(idx, 1);
        this.blocks.splice(targetIdx, 0, item);
        this._saveToCache();
        this._renderBlocks();
        this._scrollCardIntoView(item.id);
    },

    setActiveTag(tag) {
        const block = this._getActiveBlock();
        if (!block) return Toast.show('请先点击选中一个块', 'info');
        block.tag = tag;
        this._saveToCache();
        this._renderBlocks();
    },

    splitActiveBlock(direction = 'down') {
        const idx = this._getActiveIndex();
        if (idx < 0) return Toast.show('请先点击进入要分拆的块并放置光标', 'info');

        const cardEl = this.drawerEl.querySelector(`.wb-block-card[data-id="${this.activeId}"] .wb-card-editor`);
        if (!cardEl) return;

        this._restoreSavedRange(cardEl, false);
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !cardEl.contains(sel.anchorNode)) {
            return Toast.show('请先在块内点击要分拆的光标位置', 'info');
        }

        const range = sel.getRangeAt(0);
        const current = this.blocks[idx];

        if (direction === 'up') {
            const headRange = document.createRange();
            headRange.setStartBefore(cardEl.firstChild || cardEl);
            headRange.setEnd(range.startContainer, range.startOffset);
            const frag = headRange.extractContents();
            const tmp = document.createElement('div');
            tmp.appendChild(frag);
            const headHtml = tmp.innerHTML.trim();
            const remainHtml = cardEl.innerHTML.trim();
            if (!headHtml) return Toast.show('光标前方没有可分拆的内容', 'info');

            current.html = remainHtml;
            const upperBlock = { id: this._genId(), tag: 'p', html: headHtml, source: current.source, checked: false };
            this.blocks.splice(idx, 0, upperBlock);
            this._saveToCache();
            this._renderBlocks();
            this._focusCardEditor(current.id, true);
            Toast.show('⬆️ 已向上分拆为上方新块', 'success');
        } else {
            const tailRange = document.createRange();
            tailRange.setStart(range.endContainer, range.endOffset);
            tailRange.setEndAfter(cardEl.lastChild || cardEl);
            const frag = tailRange.extractContents();
            const tmp = document.createElement('div');
            tmp.appendChild(frag);
            const tailHtml = tmp.innerHTML.trim();
            const remainHtml = cardEl.innerHTML.trim();
            if (!tailHtml) return Toast.show('光标后方没有可分拆的内容', 'info');

            current.html = remainHtml;
            const lowerBlock = { id: this._genId(), tag: 'p', html: tailHtml, source: current.source, checked: false };
            this.blocks.splice(idx + 1, 0, lowerBlock);
            this.activeId = lowerBlock.id;
            this._saveToCache();
            this._renderBlocks();
            this._focusCardEditor(lowerBlock.id, true);
            Toast.show('⬇️ 已向下分拆为下方新块', 'success');
        }
    },

    mergeActiveBlock(direction = 'up') {
        const idx = this._getActiveIndex();
        if (idx < 0) return Toast.show('请先点击选中一个块', 'info');

        if (direction === 'up') {
            if (idx === 0) return Toast.show('上方没有可合并的块', 'info');
            const prev = this.blocks[idx - 1];
            const curr = this.blocks[idx];
            prev.html = prev.html && curr.html ? `${prev.html}<br>${curr.html}` : (prev.html || curr.html);
            this.blocks.splice(idx, 1);
            this.activeId = prev.id;
            this._saveToCache();
            this._renderBlocks();
            this._focusCardEditor(prev.id, false);
            Toast.show('⬆️ 已向上合并至上一块', 'success');
        } else {
            if (idx >= this.blocks.length - 1) return Toast.show('下方没有可合并的块', 'info');
            const curr = this.blocks[idx];
            const next = this.blocks[idx + 1];
            curr.html = curr.html && next.html ? `${curr.html}<br>${next.html}` : (curr.html || next.html);
            this.blocks.splice(idx + 1, 1);
            this._saveToCache();
            this._renderBlocks();
            this._focusCardEditor(curr.id, false);
            Toast.show('⬇️ 已向下吸入下一块', 'success');
        }
    },

    applyBgHighlight(color) {
        const cardEl = this.drawerEl.querySelector(`.wb-block-card[data-id="${this.activeId}"] .wb-card-editor`);
        if (!cardEl) return Toast.show('请先在块内选中文字', 'info');

        this._restoreSavedRange(cardEl, Boolean(color));
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !cardEl.contains(sel.anchorNode)) {
            return Toast.show('请先在块内划选文字', 'info');
        }
        const range = sel.getRangeAt(0);

        if (!color) {
            const parentMark = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer.closest('mark')
                : range.commonAncestorContainer.parentElement?.closest('mark');
            if (parentMark && cardEl.contains(parentMark)) {
                parentMark.replaceWith(document.createTextNode(parentMark.textContent));
            } else if (!range.collapsed) {
                const frag = range.extractContents();
                const tmp = document.createElement('div');
                tmp.appendChild(frag);
                tmp.querySelectorAll('mark').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
                const cleanFrag = document.createDocumentFragment();
                while (tmp.firstChild) cleanFrag.appendChild(tmp.firstChild);
                range.insertNode(cleanFrag);
            } else {
                return Toast.show('请先选中已标色的文字再清除', 'info');
            }
            cardEl.normalize();
            this.lastNonEmptyRange = null;
            Toast.show('🧹 已清除文字背景色', 'info');
        } else {
            const existingMark = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer.closest('mark')
                : range.commonAncestorContainer.parentElement?.closest('mark');

            if (existingMark && cardEl.contains(existingMark) && (range.collapsed || existingMark.textContent === range.toString().trim())) {
                existingMark.style.backgroundColor = color;
                existingMark.style.color = '#121212';
            } else {
                if (range.collapsed) return Toast.show('请先划选要标色的文字', 'info');
                const frag = range.extractContents();
                const tmp = document.createElement('div');
                tmp.appendChild(frag);
                tmp.querySelectorAll('mark').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
                const mark = document.createElement('mark');
                mark.style.backgroundColor = color;
                mark.style.color = '#121212';
                while (tmp.firstChild) mark.appendChild(tmp.firstChild);
                range.insertNode(mark);
                range.selectNodeContents(mark);
                sel.removeAllRanges();
                sel.addRange(range);
                this.lastNonEmptyRange = range.cloneRange();
            }
        }

        const block = this._getActiveBlock();
        if (block) {
            block.html = cardEl.innerHTML;
            this._saveToCache();
        }
    },

    exportToNewDocument() {
        if (this.blocks.length === 0) {
            return Toast.show('编辑容器为空，请先收入或输入内容', 'warning');
        }
        const htmlParts = this.blocks.map(b => {
            const tag = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'pre'].includes(b.tag) ? b.tag : 'p';
            if (tag === 'pre') {
                const tmp = document.createElement('div');
                tmp.innerHTML = b.html;
                tmp.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
                return `<pre><code>${this._escapeHtml(tmp.textContent || '')}</code></pre>`;
            }
            return `<${tag}>${b.html || ''}</${tag}>`;
        });

        const firstTmp = document.createElement('div');
        firstTmp.innerHTML = this.blocks[0].html || '';
        const suggestedTitle = (firstTmp.textContent || '').trim().substring(0, 18) || `重组笔记_${new Date().toISOString().slice(5, 10)}`;

        if (typeof window.openNewFileModalWithDraft === 'function') {
            window.openNewFileModalWithDraft(htmlParts.join('\n\n'), suggestedTitle);
        }
    },

    // ================= 克隆 A 部分完整文字背景色调色盘 =================
    _createMarkColorPanel() {
        if (document.getElementById('wb-mark-color-panel')) return;
        const panel = document.createElement('div');
        panel.id = 'wb-mark-color-panel';
        panel.className = 'u-popover u-hidden';
        panel.style.width = '248px';
        panel.innerHTML = `
            <div class="u-between" style="margin-bottom: 10px;">
                <span class="u-small u-bold u-muted"><i class="fa-solid fa-palette"></i> 容器文字背景色</span>
                <div class="u-row">
                    <span class="u-small u-muted">已选:</span>
                    <span id="wb-mark-preview-dot" class="mark-circle-preview" style="background-color:#ffe58f;"></span>
                </div>
            </div>
            <div class="u-between" style="margin-bottom: 10px;">
                <button type="button" class="wb-mark-swatch mark-swatch-btn active-swatch" data-color="#ffe58f" style="background:#ffe58f;" title="经典明黄"></button>
                <button type="button" class="wb-mark-swatch mark-swatch-btn" data-color="#b7eb8f" style="background:#b7eb8f;" title="薄荷柔绿"></button>
                <button type="button" class="wb-mark-swatch mark-swatch-btn" data-color="#91caff" style="background:#91caff;" title="天空浅蓝"></button>
                <button type="button" class="wb-mark-swatch mark-swatch-btn" data-color="#ffadd2" style="background:#ffadd2;" title="珊瑚柔粉"></button>
                <button type="button" class="wb-mark-swatch mark-swatch-btn" data-color="#d3adf7" style="background:#d3adf7;" title="薰衣草紫"></button>
            </div>
            <hr class="u-divider">
            <div class="u-between">
                <label class="u-row u-small u-bold" style="cursor:pointer;">
                    <span id="wb-custom-color-wrap" class="mark-circle-color-input-wrap" style="background-color:#ffd666;">
                        <input type="color" id="wb-input-custom-color" value="#ffd666" class="mark-native-color-input">
                    </span>
                    <span>自定义颜色</span>
                </label>
                <button type="button" id="wb-btn-clear-mark" class="u-btn u-btn-pill" style="height:26px;font-size:12px;">
                    <i class="fa-solid fa-eraser"></i> 清除
                </button>
            </div>
        `;
        document.body.appendChild(panel);

        const syncDots = (color, isCustom = false) => {
            const pDot = document.getElementById('wb-mark-preview-dot');
            const tDot = document.getElementById('wb-toolbar-mark-dot');
            const cWrap = document.getElementById('wb-custom-color-wrap');
            if (pDot) pDot.style.backgroundColor = color;
            if (tDot) tDot.style.backgroundColor = color;
            if (isCustom && cWrap) cWrap.style.backgroundColor = color;
            panel.querySelectorAll('.wb-mark-swatch').forEach(b => {
                b.classList.toggle('active-swatch', b.dataset.color?.toLowerCase() === color.toLowerCase());
            });
        };

        panel.addEventListener('click', (e) => {
            const swatch = e.target.closest('.wb-mark-swatch');
            if (swatch && swatch.dataset.color) {
                e.preventDefault();
                syncDots(swatch.dataset.color, false);
                this.applyBgHighlight(swatch.dataset.color);
                UIKit.closeAllPopovers();
                return;
            }
            if (e.target.closest('#wb-btn-clear-mark')) {
                e.preventDefault();
                this.applyBgHighlight(null);
                UIKit.closeAllPopovers();
            }
        });

        panel.addEventListener('input', (e) => {
            if (e.target && e.target.id === 'wb-input-custom-color') {
                syncDots(e.target.value, true);
                this.applyBgHighlight(e.target.value);
            }
        });
    },

    // ================= PC 端左边界高灵敏自由拖拽调宽 (Pointer Capture) =================
    _initResizer() {
        const resizer = this.drawerEl.querySelector('#wb-resizer');
        if (!resizer) return;

        let isDragging = false, startX = 0, startW = 0;

        resizer.addEventListener('pointerdown', (e) => {
            if (window.innerWidth < 768) return;
            isDragging = true;
            startX = e.clientX;
            startW = this.drawerEl.offsetWidth;
            resizer.classList.add('is-resizing');
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            try { resizer.setPointerCapture(e.pointerId); } catch (err) {}
            e.preventDefault();
        });

        resizer.addEventListener('pointermove', (e) => {
            if (!isDragging) return;
            const delta = startX - e.clientX;
            const maxW = Math.round(window.innerWidth * 0.78);
            const nextW = Math.max(300, Math.min(maxW, startW + delta));
            this.drawerEl.style.width = nextW + 'px';
        });

        const endDrag = (e) => {
            if (!isDragging) return;
            isDragging = false;
            resizer.classList.remove('is-resizing');
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            try { resizer.releasePointerCapture(e.pointerId); } catch (err) {}
            localStorage.setItem(this.WIDTH_KEY, String(this.drawerEl.offsetWidth));
        };

        resizer.addEventListener('pointerup', endDrag);
        resizer.addEventListener('pointercancel', endDrag);

        resizer.addEventListener('dblclick', () => {
            if (window.innerWidth < 768) return;
            this.drawerEl.style.width = '450px';
            localStorage.setItem(this.WIDTH_KEY, '450');
        });

        window.addEventListener('resize', () => {
            if (this.isOpen) this._applyResponsiveWidth();
        });
    },

    _bindGlobalSelectionTracker() {
        document.addEventListener('selectionchange', () => {
            if (!this.isOpen || !this.drawerEl) return;
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0) return;
            const range = sel.getRangeAt(0);
            const editorEl = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer.closest('.wb-card-editor')
                : range.commonAncestorContainer.parentElement?.closest('.wb-card-editor');
            if (!editorEl || !this.drawerEl.contains(editorEl)) return;

            const card = editorEl.closest('.wb-block-card');
            if (card) this.activeId = card.dataset.id;

            this.savedRange = range.cloneRange();
            if (!range.collapsed) {
                this.lastNonEmptyRange = range.cloneRange();
            }
        });
    },

    _renderShell() {
        this.drawerEl.innerHTML = `
            <div id="wb-resizer" class="wb-resizer u-pc-only" title="按住左右拖拽调整宽度（双击重置）"></div>
            <div class="wb-header">
                <div class="u-row">
                    <button type="button" id="wb-btn-back" class="u-btn u-btn-icon u-btn-ghost u-mobile-only" title="返回文档">
                        <i class="fa-solid fa-arrow-left"></i>
                    </button>
                    <span class="u-bold"><i class="fa-solid fa-layer-group" style="color:var(--primary);"></i> 编辑容器</span>
                </div>
                <div class="u-row">
                    <button type="button" id="wb-btn-export" class="u-btn u-btn-primary u-btn-pill" title="输出另存为正式新文章 (同步云端)">
                        <i class="fa-solid fa-floppy-disk"></i> 另存为
                    </button>
                    <button type="button" id="wb-btn-close" class="u-btn u-btn-icon u-btn-ghost u-pc-only" title="收起容器 (内容自动留在缓存)">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>

            <div class="wb-toolbar" id="wb-toolbar">
                <select id="wb-tag-select" class="u-select" style="width:86px;height:28px;padding:2px 6px;font-size:12px;" title="切换当前块格式">
                    <option value="p">正文 P</option>
                    <option value="h1">标题 H1</option>
                    <option value="h2">标题 H2</option>
                    <option value="h3">标题 H3</option>
                    <option value="h4">标题 H4</option>
                    <option value="h5">标题 H5</option>
                    <option value="blockquote">引用</option>
                    <option value="pre">代码块</option>
                </select>
                <span class="u-vdivider"></span>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="up" title="上移块"><i class="fa-solid fa-arrow-up"></i></button>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="down" title="下移块"><i class="fa-solid fa-arrow-down"></i></button>
                <span class="u-vdivider"></span>
                <button type="button" class="u-btn u-btn-ghost" data-wb="split-up" style="height:28px;padding:0 6px;font-size:12px;" title="向上分拆 (光标前拆至上方新块)"><i class="fa-solid fa-scissors" style="color:var(--info);"></i>↑拆</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="split-down" style="height:28px;padding:0 6px;font-size:12px;" title="向下分拆 (光标后拆至下方新块)"><i class="fa-solid fa-scissors" style="color:var(--info);"></i>↓拆</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="merge-up" style="height:28px;padding:0 6px;font-size:12px;" title="向上合并 (并入上一块)"><i class="fa-solid fa-link" style="color:var(--warning);"></i>↑合</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="merge-down" style="height:28px;padding:0 6px;font-size:12px;" title="向下合并 (吸入下一块)"><i class="fa-solid fa-link" style="color:var(--warning);"></i>↓合</button>
                <span class="u-vdivider"></span>
                <button type="button" id="wb-btn-mark" class="u-btn u-btn-ghost" style="height:28px;padding:0 7px;" title="文字背景色调色盘">
                    <i class="fa-solid fa-highlighter" style="color:#f59e0b;"></i>
                    <span id="wb-toolbar-mark-dot" style="width:9px;height:9px;border-radius:50%;background:#ffe58f;border:1px solid rgba(0,0,0,0.25);"></span>
                </button>
                <span class="u-vdivider"></span>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="add" title="新增空白块"><i class="fa-solid fa-plus" style="color:var(--success);"></i></button>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="del" title="删除当前块"><i class="fa-solid fa-trash-can" style="color:var(--danger);"></i></button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="del-checked" style="height:28px;padding:0 6px;font-size:12px;color:var(--danger);" title="删除已勾选的块">删勾选</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="clear" style="height:28px;padding:0 6px;font-size:12px;" title="清空整个容器">清空</button>
            </div>

            <div id="wb-list" class="wb-list"></div>
        `;

        this.drawerEl.querySelector('#wb-btn-back')?.addEventListener('click', () => this.toggle(false));
        this.drawerEl.querySelector('#wb-btn-close')?.addEventListener('click', () => this.toggle(false));
        this.drawerEl.querySelector('#wb-btn-export')?.addEventListener('click', () => this.exportToNewDocument());
        this.drawerEl.querySelector('#wb-tag-select')?.addEventListener('change', (e) => this.setActiveTag(e.target.value));

        const markBtn = this.drawerEl.querySelector('#wb-btn-mark');
        markBtn?.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.innerWidth < 992) {
                setTimeout(() => window.getSelection()?.removeAllRanges(), 10);
            }
            UIKit.togglePopover(markBtn, 'wb-mark-color-panel');
        });

        const tb = this.drawerEl.querySelector('#wb-toolbar');
        tb.querySelectorAll('[data-wb]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.wb;
                if (act === 'up') this.moveActiveBlock(-1);
                else if (act === 'down') this.moveActiveBlock(1);
                else if (act === 'split-up') this.splitActiveBlock('up');
                else if (act === 'split-down') this.splitActiveBlock('down');
                else if (act === 'merge-up') this.mergeActiveBlock('up');
                else if (act === 'merge-down') this.mergeActiveBlock('down');
                else if (act === 'add') this.addEmptyBlock();
                else if (act === 'del') this.deleteActiveBlock();
                else if (act === 'del-checked') this.deleteCheckedBlocks();
                else if (act === 'clear') this.clearAllBlocks();
            });
        });
    },

    _renderBlocks() {
        const listEl = this.drawerEl?.querySelector('#wb-list');
        if (!listEl) return;

        this._hideToolbarBadge();
        listEl.innerHTML = '';

        if (this.blocks.length === 0) {
            listEl.innerHTML = `
                <div class="u-muted u-small" style="text-align:center;padding:42px 16px;line-height:1.8;">
                    <i class="fa-solid fa-layer-group" style="font-size:28px;opacity:0.35;margin-bottom:10px;display:block;"></i>
                    容器暂无内容<br>
                    在左侧任意文章中选中文字，点工具栏 <b>「收入容器」</b><br>
                    或点击上方 <b>「+」</b> 新增空白块开始重组
                </div>
            `;
            return;
        }

        const tagStyleMap = {
            h1: 'font-size:20px;font-weight:700;',
            h2: 'font-size:18px;font-weight:700;',
            h3: 'font-size:16px;font-weight:700;',
            h4: 'font-size:15px;font-weight:700;',
            h5: 'font-size:14px;font-weight:700;',
            blockquote: 'border-left:3px solid var(--primary);padding-left:10px;color:var(--text-muted);',
            pre: 'font-family:monospace;font-size:13px;background:var(--bg-sub);padding:8px;border-radius:6px;white-space:pre-wrap;'
        };

        this.blocks.forEach((b, index) => {
            const card = document.createElement('div');
            card.className = `wb-block-card ${b.id === this.activeId ? 'wb-active' : ''} ${b.checked ? 'wb-checked' : ''}`;
            card.dataset.id = b.id;

            card.innerHTML = `
                <div class="wb-card-meta">
                    <label class="u-row" style="cursor:pointer;">
                        <input type="checkbox" class="wb-check" ${b.checked ? 'checked' : ''} style="accent-color:var(--danger);cursor:pointer;">
                        <span class="u-bold">#${index + 1} · ${b.tag.toUpperCase()}</span>
                    </label>
                    <span class="u-truncate" style="max-width:160px;" title="${this._escapeHtml(b.source)}">${this._escapeHtml(b.source)}</span>
                </div>
                <div class="wb-card-editor" contenteditable="true" style="${tagStyleMap[b.tag] || ''}"></div>
            `;

            const editorEl = card.querySelector('.wb-card-editor');
            editorEl.innerHTML = b.html || '';

            card.querySelector('.wb-check').addEventListener('change', (e) => {
                b.checked = e.target.checked;
                card.classList.toggle('wb-checked', b.checked);
                this._saveToCache();
            });

            const setActive = () => {
                this.activeId = b.id;
                listEl.querySelectorAll('.wb-block-card').forEach(c => c.classList.toggle('wb-active', c.dataset.id === b.id));
                const sel = this.drawerEl.querySelector('#wb-tag-select');
                if (sel) sel.value = b.tag;
            };

            card.addEventListener('mousedown', setActive);
            editorEl.addEventListener('focus', setActive);
            editorEl.addEventListener('input', () => {
                b.html = editorEl.innerHTML;
                this._saveToCache();
            });

            editorEl.addEventListener('paste', (e) => {
                e.preventDefault();
                const text = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
                if (!text) return;
                const clean = text.replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, '').replace(/\r\n/g, '\n');
                const html = b.tag === 'pre'
                    ? this._escapeHtml(clean)
                    : this._escapeHtml(clean).replace(/\n/g, '<br>');
                document.execCommand('insertHTML', false, html);
                b.html = editorEl.innerHTML;
                this._saveToCache();
            });

            listEl.appendChild(card);
        });

        const activeBlock = this._getActiveBlock();
        const tagSel = this.drawerEl.querySelector('#wb-tag-select');
        if (activeBlock && tagSel) tagSel.value = activeBlock.tag;
    },

    _hideToolbarBadge() {
        document.getElementById('workbench-count-badge')?.classList.add('u-hidden');
    },

    _restoreSavedRange(editorEl, preferNonEmpty = false) {
        const targetRange = (preferNonEmpty && this.lastNonEmptyRange && editorEl.contains(this.lastNonEmptyRange.commonAncestorContainer))
            ? this.lastNonEmptyRange
            : (this.savedRange && editorEl.contains(this.savedRange.commonAncestorContainer) ? this.savedRange : null);

        if (targetRange) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(targetRange.cloneRange());
        }
    },

    _focusCardEditor(id, toStart = false) {
        const el = this.drawerEl?.querySelector(`.wb-block-card[data-id="${id}"] .wb-card-editor`);
        if (!el) return;
        el.focus();
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(toStart);
        sel.removeAllRanges();
        sel.addRange(range);
        this.savedRange = range.cloneRange();
    },

    _scrollCardIntoView(id) {
        this.drawerEl?.querySelector(`.wb-block-card[data-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },

    _scrollToBottom() {
        const listEl = this.drawerEl?.querySelector('#wb-list');
        if (listEl) listEl.scrollTop = listEl.scrollHeight;
    },

    _getActiveIndex() {
        return this.blocks.findIndex(b => b.id === this.activeId);
    },

    _getActiveBlock() {
        return this.blocks.find(b => b.id === this.activeId) || null;
    },

    _genId() {
        return 'wb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    },

    _escapeHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    _sanitizeInlineHtml(html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html || '';
        tmp.querySelectorAll('script, style, iframe, button, input').forEach(el => el.remove());
        return tmp.innerHTML.trim();
    },

    _saveToCache() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.blocks));
        } catch (err) {
            console.warn('编辑容器缓存写入失败:', err);
        }
    },

    _loadFromCache() {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            this.blocks = Array.isArray(parsed) ? parsed : [];
            this.activeId = this.blocks[0]?.id || null;
        } catch (err) {
            this.blocks = [];
        }
    }
};
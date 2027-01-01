// workbench/wbDrawer.js - B部分：双态编辑容器 UI (🎨文本修饰与展示 ↔ 🤖LLM Prompt预处理) | @version v4.1.0-dev.2
const WorkbenchDrawer = {
    WIDTH_KEY: 'unidoc_wb_width',
    drawerEl: null,
    isOpen: false,
    savedRange: null,
    lastNonEmptyRange: null,
    targetLlm: 'gemini',
    templateId: 'free',
    extraInstruction: '',

    init() {
        this.drawerEl = document.getElementById('workbench-drawer');
        if (!this.drawerEl || typeof WbCore === 'undefined') return;

        WbCore.init();
        this._renderShell();
        this._createMarkColorPanel();
        this._initResizer();
        this._bindGlobalSelectionTracker();
        this._renderCurrentMode();
    },

    getCount() { return 0; },

    toggle(forceState = null) {
        if (!this.drawerEl) return;
        const next = forceState !== null ? Boolean(forceState) : !this.isOpen;
        this.isOpen = next;
        this.drawerEl.classList.toggle('u-hidden', !next);
        if (next) {
            UIKit.closeAllPopovers();
            this._applyResponsiveWidth();
            this._renderCurrentMode();
        }
    },

    _applyResponsiveWidth() {
        if (!this.drawerEl) return;
        if (window.innerWidth < 768) {
            this.drawerEl.style.width = '';
        } else {
            const savedW = parseInt(localStorage.getItem(this.WIDTH_KEY) || '480', 10);
            const maxW = Math.round(window.innerWidth * 0.78);
            this.drawerEl.style.width = Math.max(320, Math.min(maxW, savedW)) + 'px';
        }
    },

    // 🌟 从 A 区一键收入选中纯文本或当前段落
    captureFromEditor(customPayload = null) {
        const data = customPayload || (typeof EditorManager !== 'undefined' && typeof EditorManager.getSelectionForWorkbench === 'function'
            ? EditorManager.getSelectionForWorkbench()
            : null);

        if (!data || (!data.text && !data.html)) {
            return Toast.show('请先在左侧文章中选中文字，或将光标放在要收集的段落里', 'warning');
        }

        const cleanHtml = WbCore.sanitizeInlineHtml(data.html || WbCore.escapeHtml(data.text).replace(/\n/g, '<br>'));
        const newBlock = WbCore.addBlock({
            tag: 'p',
            role: 'content',
            html: cleanHtml,
            source: data.sourceDoc || '手工录入'
        });

        if (!this.isOpen) this.toggle(true);
        else this._renderCurrentMode();

        this._scrollToBottom();
        Toast.show(`📥 已收入编辑容器（来源：${newBlock.source}）`, 'success');
    },

    switchMode(mode) {
        WbCore.mode = mode === 'llm' ? 'llm' : 'style';
        UIKit.closeAllPopovers();
        this._renderCurrentMode();
    },

    // ================= 🎨 文本修饰与块操作 =================
    applyInlineTag(type) {
        const cardEl = this._getActiveCardEditor();
        if (!cardEl) return Toast.show('请先点击进入一个块并划选文字', 'info');

        this._restoreSavedRange(cardEl, true);
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !cardEl.contains(sel.anchorNode)) {
            return Toast.show('请先在块内划选文字', 'info');
        }
        const range = sel.getRangeAt(0);
        const text = range.toString();

        if (type === 'bold' || type === 'italic') {
            if (range.collapsed) return Toast.show('请先划选要修饰的文字', 'info');
            const tag = type === 'bold' ? 'strong' : 'em';
            const existing = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer.closest(tag)
                : range.commonAncestorContainer.parentElement?.closest(tag);
            if (existing && cardEl.contains(existing)) {
                existing.replaceWith(document.createTextNode(existing.textContent));
            } else {
                const el = document.createElement(tag);
                el.appendChild(range.extractContents());
                range.insertNode(el);
            }
        } else if (type === 'link') {
            const href = prompt('请输入超链接 URL:', 'https://');
            if (!href || !href.trim() || href.trim() === 'https://') return;
            const a = document.createElement('a');
            a.href = href.trim();
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = text.trim() || href.trim();
            range.deleteContents();
            range.insertNode(a);
        }

        WbCore.updateHtml(WbCore.activeId, cardEl.innerHTML);
    },

    // 🌟 彻底根治“段落开头空格填充背景色无法取消”的增强版高亮引擎
    applyBgHighlight(color) {
        const cardEl = this._getActiveCardEditor();
        if (!cardEl) return Toast.show('请先点击选中一个块', 'info');

        this._restoreSavedRange(cardEl, Boolean(color));
        const sel = window.getSelection();

        // 1. 清除背景色（全局相交扫描 + 空白残影清理 + 整块兜底清除）
        if (!color) {
            let removed = 0;

            // 先自动清掉块内所有纯空白残影 <mark>（专门根治开头空格高亮）
            cardEl.querySelectorAll('mark').forEach(m => {
                if (m.textContent.replace(/[\u200B-\u200D\uFEFF\s]/g, '') === '') {
                    m.replaceWith(document.createTextNode(m.textContent));
                    removed++;
                }
            });

            if (sel && sel.rangeCount > 0 && cardEl.contains(sel.anchorNode)) {
                const range = sel.getRangeAt(0);
                // 若光标在某个 <mark> 内
                const parentMark = range.commonAncestorContainer.nodeType === 1
                    ? range.commonAncestorContainer.closest('mark')
                    : range.commonAncestorContainer.parentElement?.closest('mark');
                if (parentMark && cardEl.contains(parentMark)) {
                    parentMark.replaceWith(document.createTextNode(parentMark.textContent));
                    removed++;
                }
                // 扫描所有与选区哪怕相交 1px 的 <mark>
                if (!range.collapsed) {
                    cardEl.querySelectorAll('mark').forEach(m => {
                        if (sel.containsNode(m, true)) {
                            m.replaceWith(document.createTextNode(m.textContent));
                            removed++;
                        }
                    });
                }
            }

            // 终极兜底：若用户未精确选中但块内仍有背景色，直接清除当前块全部背景色
            if (removed === 0) {
                const allMarks = cardEl.querySelectorAll('mark');
                if (allMarks.length > 0) {
                    allMarks.forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
                    removed = allMarks.length;
                }
            }

            cardEl.normalize();
            this.lastNonEmptyRange = null;
            WbCore.updateHtml(WbCore.activeId, cardEl.innerHTML);
            Toast.show(removed > 0 ? '🧹 已清除文字背景色' : '当前块没有背景色可清除', 'info');
            return;
        }

        // 2. 添加 / 更新背景色（禁止给纯空格上色，从源头杜绝开头空格残影）
        if (!sel || sel.rangeCount === 0 || !cardEl.contains(sel.anchorNode)) {
            return Toast.show('请先在块内划选文字', 'info');
        }
        const range = sel.getRangeAt(0);
        const existingMark = range.commonAncestorContainer.nodeType === 1
            ? range.commonAncestorContainer.closest('mark')
            : range.commonAncestorContainer.parentElement?.closest('mark');

        if (existingMark && cardEl.contains(existingMark) && (range.collapsed || existingMark.textContent === range.toString().trim())) {
            existingMark.style.backgroundColor = color;
            existingMark.style.color = '#121212';
        } else {
            if (range.collapsed || range.toString().trim() === '') {
                return Toast.show('请先划选有效文字（不支持仅给空格填充颜色）', 'info');
            }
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

        WbCore.updateHtml(WbCore.activeId, cardEl.innerHTML);
    },

    splitActiveBlock(direction = 'down') {
        const idx = WbCore.getActiveIndex();
        if (idx < 0) return Toast.show('请先点击进入要分拆的块并放置光标', 'info');
        const cardEl = this._getActiveCardEditor();
        if (!cardEl) return;

        this._restoreSavedRange(cardEl, false);
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !cardEl.contains(sel.anchorNode)) {
            return Toast.show('请先在块内点击要分拆的光标位置', 'info');
        }
        const range = sel.getRangeAt(0);
        const current = WbCore.blocks[idx];

        if (direction === 'up') {
            const headRange = document.createRange();
            headRange.setStartBefore(cardEl.firstChild || cardEl);
            headRange.setEnd(range.startContainer, range.startOffset);
            const tmp = document.createElement('div');
            tmp.appendChild(headRange.extractContents());
            const headHtml = tmp.innerHTML.trim();
            if (!headHtml) return Toast.show('光标前方没有可分拆的内容', 'info');
            current.html = cardEl.innerHTML.trim();
            WbCore.blocks.splice(idx, 0, { id: WbCore.genId(), tag: 'p', role: current.role, html: headHtml, source: current.source, checked: false });
            WbCore.save();
            this._renderCurrentMode();
            this._focusCardEditor(current.id, true);
            Toast.show('⬆️ 已向上分拆为上方新块', 'success');
        } else {
            const tailRange = document.createRange();
            tailRange.setStart(range.endContainer, range.endOffset);
            tailRange.setEndAfter(cardEl.lastChild || cardEl);
            const tmp = document.createElement('div');
            tmp.appendChild(tailRange.extractContents());
            const tailHtml = tmp.innerHTML.trim();
            if (!tailHtml) return Toast.show('光标后方没有可分拆的内容', 'info');
            current.html = cardEl.innerHTML.trim();
            const lower = { id: WbCore.genId(), tag: 'p', role: current.role, html: tailHtml, source: current.source, checked: false };
            WbCore.blocks.splice(idx + 1, 0, lower);
            WbCore.setActive(lower.id);
            WbCore.save();
            this._renderCurrentMode();
            this._focusCardEditor(lower.id, true);
            Toast.show('⬇️ 已向下分拆为下方新块', 'success');
        }
    },

    exportToNewDocument() {
        if (WbCore.blocks.length === 0) return Toast.show('编辑容器为空', 'warning');
        const { html, suggestedTitle } = WbCore.exportFormalHtml();
        if (typeof window.openNewFileModalWithDraft === 'function') {
            window.openNewFileModalWithDraft(html, suggestedTitle);
        }
    },

    // ================= 壳子与双态视图渲染 =================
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
                    <button type="button" id="wb-btn-export" class="u-btn u-btn-primary u-btn-pill" title="另存为正式新文章 (同步云端)">
                        <i class="fa-solid fa-floppy-disk"></i> 另存为
                    </button>
                    <button type="button" id="wb-btn-close" class="u-btn u-btn-icon u-btn-ghost u-pc-only" title="收起容器">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>

            <!-- 🌟 双模式一键切换条：🎨 文本修饰与展示 ↔ 🤖 LLM Prompt 预处理 -->
            <div class="wb-mode-tabs">
                <button type="button" class="wb-mode-tab is-active" data-wb-mode="style">
                    <i class="fa-solid fa-palette"></i> 文本修饰与展示
                </button>
                <button type="button" class="wb-mode-tab" data-wb-mode="llm">
                    <i class="fa-solid fa-robot"></i> LLM Prompt 预处理
                </button>
            </div>

            <!-- 模式 1：🎨 文本修饰与块编排工具栏 -->
            <div class="wb-toolbar" id="wb-style-toolbar">
                <select id="wb-tag-select" class="u-select" style="width:80px;height:28px;padding:2px 5px;font-size:12px;" title="切换当前块格式">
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
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="bold" title="加粗"><i class="fa-solid fa-bold"></i></button>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="italic" title="斜体"><i class="fa-solid fa-italic"></i></button>
                <button type="button" id="wb-btn-mark" class="u-btn u-btn-ghost" style="height:28px;padding:0 6px;" title="文字背景色调色盘">
                    <i class="fa-solid fa-highlighter" style="color:#f59e0b;"></i>
                    <span id="wb-toolbar-mark-dot" style="width:9px;height:9px;border-radius:50%;background:#ffe58f;border:1px solid rgba(0,0,0,0.25);"></span>
                </button>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="link" title="插入链接"><i class="fa-solid fa-link"></i></button>
                <span class="u-vdivider"></span>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="up" title="上移块"><i class="fa-solid fa-arrow-up"></i></button>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="down" title="下移块"><i class="fa-solid fa-arrow-down"></i></button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="split-up" style="height:28px;padding:0 5px;font-size:12px;" title="向上分拆">↑拆</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="split-down" style="height:28px;padding:0 5px;font-size:12px;" title="向下分拆">↓拆</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="merge-up" style="height:28px;padding:0 5px;font-size:12px;" title="向上合并">↑合</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="merge-down" style="height:28px;padding:0 5px;font-size:12px;" title="向下合并">↓合</button>
                <span class="u-vdivider"></span>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="add" title="新增空白块"><i class="fa-solid fa-plus" style="color:var(--success);"></i></button>
                <button type="button" class="u-btn u-btn-icon u-btn-ghost" data-wb="del" title="删除当前块"><i class="fa-solid fa-trash-can" style="color:var(--danger);"></i></button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="del-checked" style="height:28px;padding:0 5px;font-size:12px;color:var(--danger);">删勾选</button>
                <button type="button" class="u-btn u-btn-ghost" data-wb="clear" style="height:28px;padding:0 5px;font-size:12px;">清空</button>
            </div>

            <!-- 模式 1 内容区：块卡片列表 -->
            <div id="wb-list" class="wb-list"></div>

            <!-- 模式 2 内容区：🤖 LLM Prompt 预处理工作台 -->
            <div id="wb-llm-panel" class="wb-prompt-box u-hidden">
                <div class="u-row">
                    <div class="u-grow">
                        <label class="u-label">目标大模型格式</label>
                        <select id="wb-llm-target" class="u-select" style="height:32px;padding:4px 8px;">
                            <option value="gemini">Google Gemini (Markdown 层级)</option>
                            <option value="claude">Claude (语义 XML 标签)</option>
                            <option value="chatgpt">ChatGPT (结构化分段)</option>
                        </select>
                    </div>
                    <div class="u-grow">
                        <label class="u-label">清洗与重组模板</label>
                        <select id="wb-llm-template" class="u-select" style="height:32px;padding:4px 8px;"></select>
                    </div>
                </div>
                <div>
                    <label class="u-label">补充任务指令 (可选)</label>
                    <input type="text" id="wb-llm-extra" class="u-input" placeholder="例如：用更通俗的语言改写，控制在 500 字以内...">
                </div>
                <div class="u-between u-small u-muted">
                    <span><i class="fa-solid fa-broom" style="color:var(--success);"></i> 已自动剥离全部颜色与修饰标签</span>
                    <span id="wb-llm-stats" class="u-bold" style="color:var(--primary);">0 字 · ~0 Tokens</span>
                </div>
                <textarea id="wb-prompt-output" class="wb-prompt-output" placeholder="切换回「文本修饰与展示」收入或编辑块内容，此处将自动编译出纯净精准的 Prompt..."></textarea>
                <div class="u-row">
                    <button type="button" id="wb-btn-copy-prompt" class="u-btn u-btn-primary u-btn-pill u-grow" style="height:34px;">
                        <i class="fa-regular fa-copy"></i> 一键复制精准 Prompt
                    </button>
                    <button type="button" id="wb-btn-strip-cards" class="u-btn u-btn-pill" style="height:34px;" title="永久清除原卡片内的全部视觉修饰">
                        <i class="fa-solid fa-eraser"></i> 洗净原块
                    </button>
                </div>
            </div>
        `;

        // 填充模板下拉项
        const tplSel = this.drawerEl.querySelector('#wb-llm-template');
        if (tplSel && typeof WbPromptEngine !== 'undefined') {
            Object.entries(WbPromptEngine.TEMPLATES).forEach(([id, t]) => {
                const opt = document.createElement('option');
                opt.value = id;
                opt.textContent = t.name;
                tplSel.appendChild(opt);
            });
        }

        // 绑定顶栏与模式切换
        this.drawerEl.querySelector('#wb-btn-back')?.addEventListener('click', () => this.toggle(false));
        this.drawerEl.querySelector('#wb-btn-close')?.addEventListener('click', () => this.toggle(false));
        this.drawerEl.querySelector('#wb-btn-export')?.addEventListener('click', () => this.exportToNewDocument());
        this.drawerEl.querySelector('#wb-tag-select')?.addEventListener('change', (e) => {
            if (WbCore.setTag(e.target.value)) this._renderCurrentMode();
        });

        this.drawerEl.querySelectorAll('[data-wb-mode]').forEach(tab => {
            tab.addEventListener('click', () => this.switchMode(tab.dataset.wbMode));
        });

        // 绑定 LLM 预处理区事件
        this.drawerEl.querySelector('#wb-llm-target')?.addEventListener('change', (e) => {
            this.targetLlm = e.target.value;
            this._refreshPromptPreview();
        });
        tplSel?.addEventListener('change', (e) => {
            this.templateId = e.target.value;
            this._refreshPromptPreview();
        });
        this.drawerEl.querySelector('#wb-llm-extra')?.addEventListener('input', (e) => {
            this.extraInstruction = e.target.value;
            this._refreshPromptPreview();
        });
        this.drawerEl.querySelector('#wb-btn-copy-prompt')?.addEventListener('click', () => {
            const out = this.drawerEl.querySelector('#wb-prompt-output')?.value || '';
            WbPromptEngine.copyCompiledPrompt(out);
        });
        this.drawerEl.querySelector('#wb-btn-strip-cards')?.addEventListener('click', () => {
            if (WbCore.blocks.length === 0) return;
            WbCore.stripAllDecorations();
            this._refreshPromptPreview();
            Toast.show('🧼 已将容器内所有块的视觉修饰洗净为纯文本', 'success');
        });

        // 绑定 🎨 修饰工具栏按钮
        const markBtn = this.drawerEl.querySelector('#wb-btn-mark');
        markBtn?.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.innerWidth < 992) setTimeout(() => window.getSelection()?.removeAllRanges(), 10);
            UIKit.togglePopover(markBtn, 'wb-mark-color-panel');
        });

        this.drawerEl.querySelectorAll('[data-wb]').forEach(btn => {
            btn.addEventListener('click', () => {
                const act = btn.dataset.wb;
                if (act === 'bold' || act === 'italic' || act === 'link') this.applyInlineTag(act);
                else if (act === 'up') { const m = WbCore.moveActive(-1); if (m) { this._renderCurrentMode(); this._scrollCardIntoView(m.id); } }
                else if (act === 'down') { const m = WbCore.moveActive(1); if (m) { this._renderCurrentMode(); this._scrollCardIntoView(m.id); } }
                else if (act === 'split-up') this.splitActiveBlock('up');
                else if (act === 'split-down') this.splitActiveBlock('down');
                else if (act === 'merge-up' || act === 'merge-down') {
                    const res = WbCore.mergeActive(act === 'merge-up' ? 'up' : 'down');
                    if (!res.ok) return Toast.show(res.msg, 'info');
                    this._renderCurrentMode();
                    this._focusCardEditor(res.focusId, false);
                    Toast.show(res.msg, 'success');
                }
                else if (act === 'add') {
                    const nb = WbCore.addBlock({ source: '新建块', insertAfterActive: true });
                    this._renderCurrentMode();
                    this._focusCardEditor(nb.id, true);
                }
                else if (act === 'del') { if (WbCore.deleteActive()) this._renderCurrentMode(); }
                else if (act === 'del-checked') {
                    const cnt = WbCore.deleteChecked();
                    if (cnt === 0) return Toast.show('请先勾选左侧复选框', 'info');
                    this._renderCurrentMode();
                    Toast.show(`🗑️ 已删除 ${cnt} 个块`, 'success');
                }
                else if (act === 'clear') {
                    if (WbCore.blocks.length && confirm('确定要清空容器内的全部内容吗？(不会影响原文档)')) {
                        WbCore.clearAll();
                        this._renderCurrentMode();
                    }
                }
            });
        });
    },

    _renderCurrentMode() {
        const isLlm = WbCore.mode === 'llm';
        this.drawerEl.querySelectorAll('[data-wb-mode]').forEach(t => {
            t.classList.toggle('is-active', t.dataset.wbMode === WbCore.mode);
        });
        this.drawerEl.querySelector('#wb-style-toolbar')?.classList.toggle('u-hidden', isLlm);
        this.drawerEl.querySelector('#wb-list')?.classList.toggle('u-hidden', isLlm);
        this.drawerEl.querySelector('#wb-llm-panel')?.classList.toggle('u-hidden', !isLlm);

        if (isLlm) this._refreshPromptPreview();
        else this._renderBlocks();
    },

    _refreshPromptPreview() {
        const outEl = this.drawerEl?.querySelector('#wb-prompt-output');
        const statsEl = this.drawerEl?.querySelector('#wb-llm-stats');
        if (!outEl || typeof WbPromptEngine === 'undefined') return;

        const compiled = WbPromptEngine.compile(WbCore.blocks, {
            targetLlm: this.targetLlm,
            templateId: this.templateId,
            extraInstruction: this.extraInstruction
        });
        outEl.value = compiled;
        if (statsEl) {
            statsEl.innerText = `${compiled.length} 字 · ~${WbCore.estimateTokens(compiled)} Tokens`;
        }
    },

    _renderBlocks() {
        const listEl = this.drawerEl?.querySelector('#wb-list');
        if (!listEl) return;
        listEl.innerHTML = '';

        if (WbCore.blocks.length === 0) {
            listEl.innerHTML = `
                <div class="u-muted u-small" style="text-align:center;padding:42px 16px;line-height:1.8;">
                    <i class="fa-solid fa-layer-group" style="font-size:28px;opacity:0.35;margin-bottom:10px;display:block;"></i>
                    容器暂无内容<br>
                    在左侧纯文本中选中文字，点工具栏 <b>「收入容器」</b><br>
                    或点击上方 <b>「+」</b> 新增空白块开始修饰或生成 LLM Prompt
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

        const roleOptsHtml = Object.entries(WbCore.ROLE_META)
            .map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');

        WbCore.blocks.forEach((b, index) => {
            const card = document.createElement('div');
            card.className = `wb-block-card ${b.id === WbCore.activeId ? 'wb-active' : ''} ${b.checked ? 'wb-checked' : ''}`;
            card.dataset.id = b.id;

            card.innerHTML = `
                <div class="wb-card-meta">
                    <div class="u-row">
                        <input type="checkbox" class="wb-check" ${b.checked ? 'checked' : ''} style="accent-color:var(--danger);cursor:pointer;">
                        <span class="u-bold">#${index + 1} · ${b.tag.toUpperCase()}</span>
                        <select class="wb-role-sel u-select" style="width:auto;height:22px;padding:0 4px;font-size:11px;" title="为 LLM Prompt 分配语义角色">
                            ${roleOptsHtml}
                        </select>
                    </div>
                    <span class="u-truncate" style="max-width:120px;" title="${WbCore.escapeHtml(b.source)}">${WbCore.escapeHtml(b.source)}</span>
                </div>
                <div class="wb-card-editor" contenteditable="true" style="${tagStyleMap[b.tag] || ''}"></div>
            `;

            const roleSel = card.querySelector('.wb-role-sel');
            roleSel.value = b.role || 'content';
            roleSel.addEventListener('change', (e) => WbCore.setRole(b.id, e.target.value));

            const editorEl = card.querySelector('.wb-card-editor');
            editorEl.innerHTML = b.html || '';

            card.querySelector('.wb-check').addEventListener('change', (e) => {
                b.checked = e.target.checked;
                card.classList.toggle('wb-checked', b.checked);
                WbCore.save();
            });

            const setActive = () => {
                WbCore.setActive(b.id);
                listEl.querySelectorAll('.wb-block-card').forEach(c => c.classList.toggle('wb-active', c.dataset.id === b.id));
                const sel = this.drawerEl.querySelector('#wb-tag-select');
                if (sel) sel.value = b.tag;
            };

            card.addEventListener('mousedown', setActive);
            editorEl.addEventListener('focus', setActive);
            editorEl.addEventListener('input', () => WbCore.updateHtml(b.id, editorEl.innerHTML));

            editorEl.addEventListener('paste', (e) => {
                e.preventDefault();
                const text = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
                if (!text) return;
                const clean = text.replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, '').replace(/\r\n/g, '\n');
                const html = b.tag === 'pre' ? WbCore.escapeHtml(clean) : WbCore.escapeHtml(clean).replace(/\n/g, '<br>');
                document.execCommand('insertHTML', false, html);
                WbCore.updateHtml(b.id, editorEl.innerHTML);
            });

            listEl.appendChild(card);
        });

        const activeBlock = WbCore.getActiveBlock();
        const tagSel = this.drawerEl.querySelector('#wb-tag-select');
        if (activeBlock && tagSel) tagSel.value = activeBlock.tag;
    },

    // ================= 调色盘、PC左边界拖拽与选区追踪 =================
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
            const maxW = Math.round(window.innerWidth * 0.78);
            const nextW = Math.max(320, Math.min(maxW, startW + (startX - e.clientX)));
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
            this.drawerEl.style.width = '480px';
            localStorage.setItem(this.WIDTH_KEY, '480');
        });
        window.addEventListener('resize', () => { if (this.isOpen) this._applyResponsiveWidth(); });
    },

    _bindGlobalSelectionTracker() {
        document.addEventListener('selectionchange', () => {
            if (!this.isOpen || !this.drawerEl || WbCore.mode !== 'style') return;
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0) return;
            const range = sel.getRangeAt(0);
            const editorEl = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer.closest('.wb-card-editor')
                : range.commonAncestorContainer.parentElement?.closest('.wb-card-editor');
            if (!editorEl || !this.drawerEl.contains(editorEl)) return;

            const card = editorEl.closest('.wb-block-card');
            if (card) WbCore.setActive(card.dataset.id);
            this.savedRange = range.cloneRange();
            if (!range.collapsed) this.lastNonEmptyRange = range.cloneRange();
        });
    },

    _getActiveCardEditor() {
        return this.drawerEl?.querySelector(`.wb-block-card[data-id="${WbCore.activeId}"] .wb-card-editor`) || null;
    },

    _restoreSavedRange(editorEl, preferNonEmpty = false) {
        const target = (preferNonEmpty && this.lastNonEmptyRange && editorEl.contains(this.lastNonEmptyRange.commonAncestorContainer))
            ? this.lastNonEmptyRange
            : (this.savedRange && editorEl.contains(this.savedRange.commonAncestorContainer) ? this.savedRange : null);
        if (target) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(target.cloneRange());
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
    }
};
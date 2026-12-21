// linkEnhancer.js - RoD 轻量独立插件：智能 Web 链接 + 跨文章内联 Hook (unidoc://) 瞬移引擎 (v2.8.2)
const LinkEnhancer = {
    editorMgr: null,
    linkPill: null,
    activeLinkEl: null,

    // 同时识别外部 http(s):// 链接 与 内部 unidoc://文档名#块ID 跨文章 Hook 链接！
    urlRegex: /((?:https?|unidoc):\/\/[^\s<>"'()（）【】《》，。；：！？]+)/g,

    init(editorManagerInstance) {
        this.editorMgr = editorManagerInstance;
        if (!this.editorMgr || !this.editorMgr.canvas) return;

        this._createLinkPill();
        this._bindEvents();
        this.linkifyAllBlocks();
        console.log('🔗 [LinkEnhancer] 智能 Web 链接与跨文章 Hook 插件已就绪');
    },

    _createLinkPill() {
        const pill = document.createElement('div');
        pill.id = 'unidoc-link-pill';
        pill.className = 'unidoc-link-pill d-none';
        pill.setAttribute('contenteditable', 'false');
        pill.innerHTML = `
            <a id="link-pill-visit" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-primary rounded-pill py-0 px-2 d-inline-flex align-items-center" style="font-size:12px;">
                <i class="fa-solid fa-arrow-up-right-from-square me-1"></i><span>点击访问</span>
            </a>
            <button type="button" id="link-pill-copy" class="btn btn-sm btn-outline-secondary rounded-pill py-0 px-2 d-inline-flex align-items-center" style="font-size:12px;">
                <i class="fa-regular fa-copy me-1"></i>复制链接
            </button>
            <button type="button" id="link-pill-edit" class="btn btn-sm btn-outline-info rounded-pill py-0 px-2 d-inline-flex align-items-center" style="font-size:12px;">
                <i class="fa-solid fa-pen me-1"></i>修改
            </button>
        `;

        pill.addEventListener('pointerdown', (e) => e.stopPropagation());

        // 点击访问 / 瞬移跳转
        pill.querySelector('#link-pill-visit')?.addEventListener('click', (e) => {
            if (!this.activeLinkEl) return;
            const href = this.activeLinkEl.getAttribute('href') || '';
            if (href.startsWith('unidoc://')) {
                e.preventDefault();
                this.hidePill();
                if (typeof window.navigateToUniDocHook === 'function') {
                    window.navigateToUniDocHook(href);
                }
                return;
            }
            if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('LINK_VISIT');
            this.hidePill();
        });

        pill.querySelector('#link-pill-copy')?.addEventListener('click', async (e) => {
            e.preventDefault();
            if (!this.activeLinkEl) return;
            const href = this.activeLinkEl.getAttribute('href') || '';
            try {
                await navigator.clipboard.writeText(href);
                Toast.show(href.startsWith('unidoc://') ? '⚓ 内部 Hook 链接已复制！' : '📋 链接已复制！', 'success');
                if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('LINK_COPY');
            } catch (err) {
                Toast.show('复制失败，请检查剪贴板权限', 'warning');
            }
            this.hidePill();
        });

        pill.querySelector('#link-pill-edit')?.addEventListener('click', (e) => {
            e.preventDefault();
            if (!this.activeLinkEl) return;
            const oldHref = this.activeLinkEl.getAttribute('href') || '';
            const newHref = prompt('实时修改链接或 Hook 地址 (清空则取消链接还原为纯文本):', oldHref);
            if (newHref === null) return;

            const trimmed = newHref.trim();
            if (!trimmed) {
                this.activeLinkEl.replaceWith(document.createTextNode(this.activeLinkEl.textContent));
                Toast.show('已移除链接，保留纯文本', 'info');
            } else {
                const isHook = trimmed.startsWith('unidoc://');
                const finalUrl = (isHook || /^https?:\/\//i.test(trimmed)) ? trimmed : `https://${trimmed}`;
                const isUrlAsText = (this.activeLinkEl.textContent.trim() === oldHref.trim());
                this.activeLinkEl.setAttribute('href', finalUrl);
                this.activeLinkEl.classList.toggle('unidoc-hook-link', isHook);
                if (isUrlAsText) this.activeLinkEl.textContent = isHook ? this._formatHookLabel(finalUrl) : finalUrl;
                Toast.show('✅ 链接已实时更新', 'success');
            }
            this.hidePill();
            this.editorMgr._triggerChange();
        });

        this.editorMgr.container.appendChild(pill);
        this.linkPill = pill;
    },

    // 将 unidoc://%E6%9E%B6%E6%9E%84.md#b-123 美化为易读的 “⚓ 架构.md”
    _formatHookLabel(hookUrl) {
        try {
            const raw = hookUrl.replace('unidoc://', '');
            const [encodedFile] = raw.split('#');
            const name = decodeURIComponent(encodedFile || '').replace(/^notes\//, '');
            return `⚓ ${name || '关联内容块'}`;
        } catch (e) {
            return '⚓ 关联内容块';
        }
    },

    showPillFor(anchorEl) {
        if (!anchorEl || !this.linkPill) return;
        this.activeLinkEl = anchorEl;
        const href = anchorEl.getAttribute('href') || '';
        const isHook = href.startsWith('unidoc://');

        const visitBtn = this.linkPill.querySelector('#link-pill-visit');
        if (visitBtn) {
            visitBtn.href = isHook ? '#' : href;
            visitBtn.className = `btn btn-sm ${isHook ? 'btn-dark' : 'btn-primary'} rounded-pill py-0 px-2 d-inline-flex align-items-center`;
            visitBtn.innerHTML = isHook
                ? '<i class="fa-solid fa-bolt text-warning me-1"></i><span>瞬移前往</span>'
                : '<i class="fa-solid fa-arrow-up-right-from-square me-1"></i><span>点击访问</span>';
        }

        this.linkPill.classList.remove('d-none');
        const containerRect = this.editorMgr.container.getBoundingClientRect();
        const linkRect = anchorEl.getBoundingClientRect();

        const topPos = linkRect.bottom - containerRect.top + this.editorMgr.container.scrollTop + 6;
        let leftPos = linkRect.left - containerRect.left;
        leftPos = Math.max(12, Math.min(containerRect.width - 250, leftPos));

        this.linkPill.style.top = `${topPos}px`;
        this.linkPill.style.left = `${leftPos}px`;
    },

    hidePill() {
        this.linkPill?.classList.add('d-none');
        this.activeLinkEl = null;
    },

    linkifyBlock(block) {
        if (!block || this.editorMgr.isReadOnly) return;
        const tag = block.tagName.toLowerCase();
        if (tag === 'pre' || tag === 'figure') return;

        // 顺手确保已存在的 unidoc:// 链接拥有专属紫罗兰色类名
        block.querySelectorAll('a[href^="unidoc://"]').forEach(a => a.classList.add('unidoc-hook-link'));

        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null, false);
        const targetNodes = [];
        let node;
        while ((node = walker.nextNode())) {
            if (node.parentElement && node.parentElement.closest('a, code, pre')) continue;
            if (this.urlRegex.test(node.nodeValue)) targetNodes.push(node);
            this.urlRegex.lastIndex = 0;
        }
        if (targetNodes.length === 0) return;

        let changed = false;
        targetNodes.forEach(textNode => {
            const text = textNode.nodeValue;
            this.urlRegex.lastIndex = 0;
            const frag = document.createDocumentFragment();
            let lastIdx = 0;
            let match;

            while ((match = this.urlRegex.exec(text)) !== null) {
                const url = match[0];
                const isHook = url.startsWith('unidoc://');
                if (match.index > lastIdx) frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));

                const a = document.createElement('a');
                a.href = url;
                if (!isHook) {
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    a.className = 'unidoc-auto-link';
                    a.textContent = url;
                } else {
                    a.className = 'unidoc-auto-link unidoc-hook-link';
                    a.textContent = this._formatHookLabel(url);
                }
                frag.appendChild(a);
                lastIdx = match.index + url.length;
                changed = true;
            }
            if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
            textNode.replaceWith(frag);
        });

        if (changed) this.editorMgr._triggerChange();
    },

    linkifyAllBlocks() {
        if (!this.editorMgr?.canvas || this.editorMgr.currentLanguage !== 'markdown') return;
        this.editorMgr.canvas.querySelectorAll('.unidoc-block').forEach(b => this.linkifyBlock(b));
    },

    _bindEvents() {
        const canvas = this.editorMgr.canvas;

        // 编辑器内点击链接：支持外部访问与内部 Hook 瞬移
        canvas.addEventListener('click', (e) => {
            const a = e.target.closest('a');
            if (a && canvas.contains(a)) {
                const href = a.getAttribute('href') || '';
                if (e.ctrlKey || e.metaKey || this.editorMgr.isReadOnly) {
                    e.preventDefault();
                    if (href.startsWith('unidoc://')) {
                        if (typeof window.navigateToUniDocHook === 'function') window.navigateToUniDocHook(href);
                    } else {
                        window.open(href, '_blank', 'noopener,noreferrer');
                    }
                    return;
                }
                e.preventDefault();
                this.showPillFor(a);
                return;
            }
            this.hidePill();
        });

        // 🌟 85% 沉浸式阅读器内点击紫色 Hook 链接：自动关闭阅读器并直接跨文章瞬移！
        document.getElementById('markdown-preview')?.addEventListener('click', (e) => {
            const a = e.target.closest('a[href^="unidoc://"]');
            if (a) {
                e.preventDefault();
                const readerEl = document.getElementById('readerModal');
                if (readerEl) bootstrap.Modal.getInstance(readerEl)?.hide();
                if (typeof window.navigateToUniDocHook === 'function') {
                    window.navigateToUniDocHook(a.getAttribute('href'));
                }
            }
        });

        canvas.addEventListener('focusout', (e) => {
            const block = e.target.closest('.unidoc-block');
            if (block) setTimeout(() => this.linkifyBlock(block), 50);
        });
        canvas.addEventListener('paste', (e) => {
            const block = e.target.closest('.unidoc-block');
            if (block) setTimeout(() => this.linkifyBlock(block), 120);
        });
        canvas.addEventListener('keyup', (e) => {
            if (e.key === ' ' || e.key === 'Enter') {
                const block = e.target.closest('.unidoc-block');
                const inLink = window.getSelection()?.anchorNode?.parentElement?.closest('a');
                if (block && !inLink && /(?:https?|unidoc):\/\//i.test(block.textContent)) this.linkifyBlock(block);
            }
        });

        canvas.addEventListener('input', () => {
            const sel = window.getSelection();
            const node = sel && sel.rangeCount > 0 ? sel.anchorNode : null;
            const a = node && (node.nodeType === 1 ? node.closest('a') : node.parentElement?.closest('a'));
            if (a && canvas.contains(a)) {
                const txt = a.textContent.trim();
                if (/^https?:\/\/\S+$/i.test(txt)) a.setAttribute('href', txt);
            }
        });

        this.editorMgr.container.addEventListener('scroll', () => {
            if (this.activeLinkEl && !this.linkPill?.classList.contains('d-none')) {
                this.showPillFor(this.activeLinkEl);
            }
        }, { passive: true });
    }
};
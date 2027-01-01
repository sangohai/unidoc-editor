// editor.js - A区纯净整纸编辑引擎 (统一画布原生写作 + 无损纯文本粘贴) | @version v3.0.0-dev.2.2
const EditorManager = {
    container: null,
    canvas: null,
    activeBlock: null,

    lastSavedRange: null,
    _lastNonEmptyTime: 0,
    _lockedMarkRange: null,

    currentLanguage: 'markdown',
    syntaxTheme: 'default',
    isReadOnly: false,
    onChangeCallback: null,

    historyStack: [],
    historyIndex: -1,
    isRestoringHistory: false,
    historyDebounceTimer: null,

    async init() {
        if (typeof marked !== 'undefined') {
            marked.setOptions({ breaks: true, gfm: true });
        }

        this.container = document.getElementById('editor-container');
        if (!this.container) throw new Error('找不到 #editor-container 容器');

        this.container.innerHTML = '';
        this.container.className = 'flex-grow-1 w-100 h-100 overflow-y-auto position-relative unidoc-scroll-container';

        // 🌟 整纸统一原生编辑画布：告别分块割裂感，Enter / Backspace / 跨段选字 100% 回归原生流畅体验
        this.canvas = document.createElement('article');
        this.canvas.id = 'unidoc-canvas';
        this.canvas.className = 'unidoc-canvas unidoc-paper-mode mx-auto';
        this.canvas.setAttribute('contenteditable', String(!this.isReadOnly));
        this.canvas.setAttribute('spellcheck', 'false');
        this.container.appendChild(this.canvas);

        this._bindCanvasEvents();
        this.setContent('', 'markdown');

        window.EditorManager = this;
    },

    // =========================================================================
    // [Layer A] 文字净水与空节点判定
    // =========================================================================
    _sanitizePlainText(rawStr) {
        if (typeof rawStr !== 'string') return '';
        return rawStr
            .replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, '')
            .replace(/\u00A0/g, ' ')
            .replace(/\r\n/g, '\n');
    },

    _cleanBlockInnerHtml(htmlStr) {
        if (typeof htmlStr !== 'string') return '';
        return htmlStr
            .replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, '')
            .replace(/^(?:\s|&nbsp;|<br\s*\/?>)+/i, '')
            .replace(/(?:\s|&nbsp;|<br\s*\/?>)+$/i, '')
            .replace(/(?:<br\s*\/?>\s*){3,}/gi, '<br><br>');
    },

    _isNodeEffectivelyEmpty(node) {
        if (!node) return true;
        if (node.nodeType === Node.TEXT_NODE) {
            return node.textContent.replace(/[\u200B-\u200D\uFEFF\u00A0\s]/g, '') === '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return true;
        const tag = node.tagName.toLowerCase();
        if (tag === 'img' || tag === 'figure' || tag === 'hr' || tag === 'iframe') return false;
        if (node.querySelector && node.querySelector('img, svg, video, iframe')) return false;
        const pureText = (node.textContent || '').replace(/[\u200B-\u200D\uFEFF\u00A0\s]/g, '');
        return pureText.length === 0;
    },

    // 🌟 智能清除修饰：划选文字点它 -> 精准清除选中文字的背景色/加粗/斜体还原纯文本；未选字 -> 清洗无效空行与残影空白高亮
    sanitizeFormat() {
        if (!this.canvas || this.isReadOnly) return;

        // 1. 优先检测是否有划选文字（兼容 PC 与手机端选区记忆）
        let sel = window.getSelection();
        let activeRange = (sel && sel.rangeCount > 0 && !sel.isCollapsed && this.canvas.contains(sel.anchorNode))
            ? sel.getRangeAt(0)
            : ((this.lastNonEmptyRange && !this.lastNonEmptyRange.collapsed && this.canvas.contains(this.lastNonEmptyRange.commonAncestorContainer))
                ? this.lastNonEmptyRange
                : null);

        if (activeRange) {
            sel.removeAllRanges();
            sel.addRange(activeRange.cloneRange());
            const range = sel.getRangeAt(0);

            // 若选区完全落在某个单行内修饰标签内，直接剥壳
            const wrapSelector = 'mark, strong, em, b, i, u, s, code';
            const ancestorWrap = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer.closest(wrapSelector)
                : range.commonAncestorContainer.parentElement?.closest(wrapSelector);

            if (ancestorWrap && this.canvas.contains(ancestorWrap) && ancestorWrap.textContent.trim() === range.toString().trim()) {
                ancestorWrap.replaceWith(document.createTextNode(ancestorWrap.textContent));
            } else {
                const frag = range.extractContents();
                const tmp = document.createElement('div');
                tmp.appendChild(frag);
                tmp.querySelectorAll('mark, strong, em, b, i, u, s, span, font, code').forEach(el => {
                    el.replaceWith(...Array.from(el.childNodes));
                });
                const cleanFrag = document.createDocumentFragment();
                while (tmp.firstChild) cleanFrag.appendChild(tmp.firstChild);
                range.insertNode(cleanFrag);
            }

            // 顺手清掉残余的纯空白 <mark>
            this.canvas.querySelectorAll('mark').forEach(m => {
                if (m.textContent.replace(/[\u200B-\u200D\uFEFF\s]/g, '') === '') {
                    m.replaceWith(document.createTextNode(m.textContent));
                }
            });

            this.canvas.normalize();
            this.lastNonEmptyRange = null;
            this._lockedMarkRange = null;
            this._triggerChange();
            Toast.show('🧼 已清除选中文字的背景色与修饰', 'success');
            return;
        }

        // 2. 未选中文字：全局清理脏 span/font、空白残影 <mark> 及无效空段
        let removedCount = 0;
        this.canvas.querySelectorAll('span, font').forEach(el => {
            if (!el.closest('figure')) el.replaceWith(...Array.from(el.childNodes));
        });
        this.canvas.querySelectorAll('mark').forEach(m => {
            if (m.textContent.replace(/[\u200B-\u200D\uFEFF\s]/g, '') === '') {
                m.replaceWith(document.createTextNode(m.textContent));
            }
        });

        Array.from(this.canvas.children).forEach(el => {
            const tag = el.tagName.toLowerCase();
            if (tag === 'figure') return;
            if (this._isNodeEffectivelyEmpty(el) && this.canvas.children.length > 1) {
                el.remove();
                removedCount++;
            } else if (tag === 'pre') {
                const codeEl = el.querySelector('code');
                if (codeEl) codeEl.textContent = this._sanitizePlainText(codeEl.textContent);
            } else {
                el.innerHTML = this._cleanBlockInnerHtml(el.innerHTML);
            }
        });

        this._triggerChange();
        Toast.show(`🧼 格式清理完成（已清除隐形字符与 ${removedCount} 个多余空行）`, 'success');
    },

    // =========================================================================
    // [Layer B] 兼容渲染原生 HTML 内容 (100% 兼容 unidoc-notes 存量老笔记)
    // =========================================================================
    createBlockElement(tagName = 'p', innerContent = '', blockId = null, updatedTime = null) {
        const tag = tagName.toLowerCase();
        const id = blockId || this._genBlockId();
        const updated = updatedTime || Date.now().toString();
        let el;

        if (tag === 'details') {
            el = document.createElement('details');
            el.setAttribute('open', '');
            const summary = document.createElement('summary');
            summary.innerHTML = innerContent.summary || '点击展开/折叠标题';

            const body = document.createElement('div');
            body.className = 'details-body';
            body.innerHTML = innerContent.body || '<p>折叠内容...</p>';

            el.appendChild(summary);
            el.appendChild(body);
        } else if (tag === 'figure') {
            el = document.createElement('figure');
            el.setAttribute('contenteditable', 'false');
            el.setAttribute('data-image-tier', 'standard');
            const img = document.createElement('img');
            const rawDataSrc = innerContent.dataSrc || innerContent.src || '';
            if (rawDataSrc) img.setAttribute('data-src', rawDataSrc);
            img.alt = innerContent.alt || '图片';
            img.className = 'img-fluid rounded shadow-sm';

            const cacheRef = (typeof ClipboardManager !== 'undefined') ? ClipboardManager.imageCache : {};
            const cleanRelPath = rawDataSrc.replace(/^notes\//, '');

            if (cleanRelPath && cacheRef[cleanRelPath]) {
                img.src = cacheRef[cleanRelPath];
            } else if (rawDataSrc && cacheRef[rawDataSrc]) {
                img.src = cacheRef[rawDataSrc];
            } else if (rawDataSrc.startsWith('data:') || rawDataSrc.startsWith('http')) {
                img.src = rawDataSrc;
            } else if (cleanRelPath.startsWith('images/')) {
                img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
                (async () => {
                    try {
                        const data = await GitHubAPI._request(`/contents/notes/${cleanRelPath}?t=${Date.now()}`);
                        if (data && data.content) {
                            const ext = cleanRelPath.split('.').pop().toLowerCase() || 'png';
                            const mime = (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg' : (ext === 'gif' ? 'image/gif' : (ext === 'webp' ? 'image/webp' : 'image/png'));
                            const fullDataUrl = `data:${mime};base64,${data.content.replace(/\s+/g, '')}`;
                            cacheRef[cleanRelPath] = fullDataUrl;
                            img.src = fullDataUrl;
                        }
                    } catch (err) {
                        console.warn('加载图片失败:', err.message);
                    }
                })();
            } else {
                img.src = innerContent.src || rawDataSrc;
            }

            const caption = document.createElement('figcaption');
            caption.setAttribute('contenteditable', String(!this.isReadOnly));
            caption.innerHTML = innerContent.caption || '添加图片注释...';

            el.appendChild(img);
            el.appendChild(caption);
        } else if (tag === 'pre') {
            el = document.createElement('pre');
            const code = document.createElement('code');
            code.textContent = typeof innerContent === 'string' ? this._sanitizePlainText(innerContent) : '';
            el.appendChild(code);
        } else if (tag === 'ul' || tag === 'ol') {
            el = document.createElement(tag);
            if (typeof innerContent === 'string' && innerContent.includes('<li')) {
                el.innerHTML = innerContent;
            } else {
                const lines = (typeof innerContent === 'string' ? innerContent : '列表项').split(/<br\s*\/?>|\n/).filter(Boolean);
                el.innerHTML = lines.length ? lines.map(l => `<li>${l}</li>`).join('') : '<li>列表项</li>';
            }
        } else {
            const validTags = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'blockquote'];
            const finalTag = validTags.includes(tag) ? tag : 'p';
            el = document.createElement(finalTag);
            el.innerHTML = typeof innerContent === 'string' ? innerContent : '';
        }

        el.setAttribute('data-block-id', id);
        el.setAttribute('data-updated', updated);
        return el;
    },

    // =========================================================================
    // 基础行内修饰 (加粗 / 斜体 / 文字背景色 / 链接 / 图片 / 代码块)
    // =========================================================================
    applyMarkdownFormat(formatType) {
        return this.applyTagEffect(formatType);
    },

    applyTagEffect(formatType) {
        if (this.isReadOnly) return;

        if (formatType === 'image') {
            if (typeof window.openInsertImageModal === 'function') {
                window.openInsertImageModal();
            } else if (typeof ClipboardManager !== 'undefined' && typeof ClipboardManager.openLocalImagePicker === 'function') {
                ClipboardManager.openLocalImagePicker();
            }
            return;
        }

        if (formatType === 'mark') {
            this.applyHighlightColor('#ffe58f');
            return;
        }

        this._restoreSavedRange();
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return Toast.show('请先在文档内选择文字或放置光标', 'info');
        }
        const range = selection.getRangeAt(0);
        if (!this.canvas.contains(range.commonAncestorContainer)) return;

        const selectedText = this._sanitizePlainText(range.toString());

        if (formatType === 'code' && (selectedText.includes('\n') || !selectedText)) {
            this.insertCodeWindowBlock(selectedText || '');
            return;
        }

        const tagMap = { bold: 'strong', italic: 'em', code: 'code', link: 'a' };
        const targetInlineTag = tagMap[formatType];
        if (!targetInlineTag) return;

        const existingParentTag = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? range.commonAncestorContainer.closest(targetInlineTag)
            : range.commonAncestorContainer.parentElement?.closest(targetInlineTag);

        if (existingParentTag && this.canvas.contains(existingParentTag) && formatType !== 'link') {
            const cleanTextNode = document.createTextNode(existingParentTag.textContent);
            existingParentTag.replaceWith(cleanTextNode);
            const newRange = document.createRange();
            newRange.selectNodeContents(cleanTextNode);
            selection.removeAllRanges();
            selection.addRange(newRange);
            this._saveCurrentRange();
            this._triggerChange();
            return;
        }

        let wrapperEl;
        switch (formatType) {
            case 'bold':
                wrapperEl = document.createElement('strong');
                wrapperEl.textContent = selectedText || '加粗文字';
                break;
            case 'italic':
                wrapperEl = document.createElement('em');
                wrapperEl.textContent = selectedText || '斜体文字';
                break;
            case 'code':
                wrapperEl = document.createElement('code');
                wrapperEl.textContent = selectedText || 'code';
                break;
            case 'link': {
                const defaultUrl = existingParentTag ? existingParentTag.getAttribute('href') : 'https://';
                const href = prompt('请输入超链接 URL (留空可移除链接):', defaultUrl);
                if (href === null) return;
                if (href.trim() === '' && existingParentTag) {
                    existingParentTag.replaceWith(document.createTextNode(existingParentTag.textContent));
                    this._triggerChange();
                    return;
                }
                if (!href.trim() || href.trim() === 'https://') return;
                if (existingParentTag) {
                    existingParentTag.href = href.trim();
                    this._triggerChange();
                    return;
                }
                wrapperEl = document.createElement('a');
                wrapperEl.href = href.trim();
                wrapperEl.target = '_blank';
                wrapperEl.rel = 'noopener noreferrer';
                wrapperEl.textContent = selectedText || href.trim();
                break;
            }
            default:
                return;
        }

        range.deleteContents();
        range.insertNode(wrapperEl);
        range.selectNodeContents(wrapperEl);
        selection.removeAllRanges();
        selection.addRange(range);
        this._saveCurrentRange();
        this._triggerChange();
    },

    lockSelectionAndDismissNativeMenu() {
        this._saveCurrentRange();
        const bestRange = (this.lastNonEmptyRange && this.canvas.contains(this.lastNonEmptyRange.commonAncestorContainer))
            ? this.lastNonEmptyRange
            : this.lastSavedRange;
        if (bestRange) {
            this._lockedMarkRange = bestRange.cloneRange();
        }
        // 🌟 手机端锁死选区后，立刻驱散 Android/iOS 原生 {剪切|复制|全选} 快捷菜单，彻底消除遮挡！
        if (window.innerWidth < 992) {
            setTimeout(() => {
                window.getSelection()?.removeAllRanges();
                this.canvas?.blur();
            }, 10);
        }
    },

    applyHighlightColor(color = '#ffe58f') {
        if (this.isReadOnly) return;

        let candidateRange = null;
        if (color) {
            // 上色时必须严格优先取非空选区，绝不误取空白光标
            if (this._lockedMarkRange && !this._lockedMarkRange.collapsed && this.canvas.contains(this._lockedMarkRange.commonAncestorContainer)) {
                candidateRange = this._lockedMarkRange;
            } else if (this.lastNonEmptyRange && !this.lastNonEmptyRange.collapsed && this.canvas.contains(this.lastNonEmptyRange.commonAncestorContainer)) {
                candidateRange = this.lastNonEmptyRange;
            } else {
                candidateRange = this.lastSavedRange;
            }
        } else {
            // 清除高亮时允许光标停在 <mark> 内或框选
            candidateRange = (this._lockedMarkRange && this.canvas.contains(this._lockedMarkRange.commonAncestorContainer))
                ? this._lockedMarkRange
                : (this.lastNonEmptyRange && this.canvas.contains(this.lastNonEmptyRange.commonAncestorContainer)
                    ? this.lastNonEmptyRange
                    : this.lastSavedRange);
        }

        if (candidateRange && this.canvas.contains(candidateRange.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(candidateRange.cloneRange());
        }

        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return Toast.show('请先选中需要操作的文字内容', 'info');
        }
        const range = selection.getRangeAt(0);
        if (!this.canvas.contains(range.commonAncestorContainer)) return;

        // 清除文字背景色
        if (!color) {
            const parentMark = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
                ? range.commonAncestorContainer.closest('mark')
                : range.commonAncestorContainer.parentElement?.closest('mark');

            if (parentMark && this.canvas.contains(parentMark)) {
                parentMark.replaceWith(document.createTextNode(parentMark.textContent));
                this.canvas.normalize();
                this._lockedMarkRange = null;
                this._triggerChange();
                Toast.show('🧹 已移除文字背景色', 'info');
                return;
            }

            if (!range.collapsed) {
                const fragment = range.extractContents();
                const tempDiv = document.createElement('div');
                tempDiv.appendChild(fragment);
                const marks = tempDiv.querySelectorAll('mark');
                if (marks.length > 0) {
                    marks.forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
                    const cleanFrag = document.createDocumentFragment();
                    while (tempDiv.firstChild) cleanFrag.appendChild(tempDiv.firstChild);
                    range.insertNode(cleanFrag);
                    this.canvas.normalize();
                    this._lockedMarkRange = null;
                    this._triggerChange();
                    Toast.show('🧹 已移除选中区域的文字背景色', 'info');
                    return;
                }
            }
            return Toast.show('请先选中带有背景色的文字再点击清除', 'info');
        }

        // 修改已有背景色
        const existingMark = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? range.commonAncestorContainer.closest('mark')
            : range.commonAncestorContainer.parentElement?.closest('mark');

        if (existingMark && this.canvas.contains(existingMark) && (range.collapsed || existingMark.textContent === range.toString().trim())) {
            existingMark.style.backgroundColor = color;
            existingMark.style.color = '#121212';
            this._saveCurrentRange();
            this._lockedMarkRange = this.lastSavedRange ? this.lastSavedRange.cloneRange() : null;
            this._triggerChange();
            Toast.show('🖍️ 已更新文字背景色', 'success');
            return;
        }

        // 新增背景色
        const selectedText = this._sanitizePlainText(range.toString());
        if (!selectedText) {
            return Toast.show('请先选中文字，再选择背景颜色', 'info');
        }

        const fragment = range.extractContents();
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(fragment);
        tempDiv.querySelectorAll('mark').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));

        const markEl = document.createElement('mark');
        markEl.style.backgroundColor = color;
        markEl.style.color = '#121212';
        while (tempDiv.firstChild) markEl.appendChild(tempDiv.firstChild);

        range.insertNode(markEl);
        range.selectNodeContents(markEl);
        selection.removeAllRanges();
        selection.addRange(range);
        this._saveCurrentRange();
        this._lockedMarkRange = this.lastSavedRange ? this.lastSavedRange.cloneRange() : null;
        if (window.innerWidth < 992) {
            setTimeout(() => window.getSelection()?.removeAllRanges(), 30);
        }
        this._triggerChange();
    },

    insertCodeWindowBlock(initialCode = '') {
        if (this.isReadOnly || !this.canvas) return;
        const cleanCode = initialCode ? this._sanitizePlainText(initialCode) : '// 在此输入代码...';
        const codeBlock = this.createBlockElement('pre', cleanCode);
        const anchor = this._getCurrentTopElement();
        if (anchor) anchor.after(codeBlock);
        else this.canvas.appendChild(codeBlock);
        codeBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._focusElement(codeBlock.querySelector('code') || codeBlock, !initialCode);
        this._triggerChange();
    },

    insertExternalImageBlock(url, captionText = '') {
        if (this.isReadOnly || !this.canvas || !url) return;
        const cleanUrl = this._sanitizePlainText(url).trim();
        const cleanCap = this._sanitizePlainText(captionText).trim() || '图片注释说明...';

        const figBlock = this.createBlockElement('figure', {
            src: cleanUrl,
            dataSrc: cleanUrl,
            alt: cleanCap,
            caption: cleanCap
        });

        const anchor = this._getCurrentTopElement();
        if (anchor) anchor.after(figBlock);
        else this.canvas.appendChild(figBlock);
        figBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._triggerChange();
        Toast.show('🖼️ 已插入外部图片', 'success');
    },

    // =========================================================================
    // 100% 完整纯文本安全粘贴 (不分块，原样保留全部文字与换行)
    // =========================================================================
    _buildLinesFragment(textChunk) {
        const frag = document.createDocumentFragment();
        const lines = textChunk.split('\n');
        let lastNode = null;
        lines.forEach((line, idx) => {
            if (idx > 0) {
                const br = document.createElement('br');
                frag.appendChild(br);
                lastNode = br;
            }
            if (line.length > 0) {
                const tn = document.createTextNode(line);
                frag.appendChild(tn);
                lastNode = tn;
            }
        });
        return { frag, lastNode };
    },

    insertPlainTextSafe(rawText) {
        if (this.isReadOnly || !this.canvas || typeof rawText !== 'string') return;
        const cleanText = this._sanitizePlainText(rawText);
        if (!cleanText) return;

        let sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !this.canvas.contains(sel.anchorNode)) {
            if (!this._restoreSavedRange()) {
                this._focusElement(this.canvas, false);
            }
            sel = window.getSelection();
        }
        if (!sel || sel.rangeCount === 0) return;

        const range = sel.getRangeAt(0);
        const insidePre = range.startContainer.nodeType === Node.ELEMENT_NODE
            ? range.startContainer.closest('pre')
            : range.startContainer.parentElement?.closest('pre');

        if (this.currentLanguage !== 'markdown' || insidePre) {
            range.deleteContents();
            const textNode = document.createTextNode(cleanText);
            range.insertNode(textNode);
            range.setStartAfter(textNode);
            range.setEndAfter(textNode);
            sel.removeAllRanges();
            sel.addRange(range);
            this._saveCurrentRange();
            this._triggerChange();
            return;
        }

        range.deleteContents();
        const { frag, lastNode } = this._buildLinesFragment(cleanText);
        range.insertNode(frag);

        if (lastNode) {
            range.setStartAfter(lastNode);
            range.setEndAfter(lastNode);
            sel.removeAllRanges();
            sel.addRange(range);
        }
        this._saveCurrentRange();
        this._triggerChange();
    },

    // 🌟 供 B 容器 [📥 收入容器] 一键抓取选中文字或当前光标所在段落
    getSelectionForWorkbench() {
        if (!this.canvas) return null;
        this._restoreSavedRange();

        const sel = window.getSelection();
        const sourceDoc = (typeof AppState !== 'undefined' && AppState.currentFilePath)
            ? AppState.currentFilePath.replace(/^notes\//, '')
            : '首页速记';

        if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            const range = sel.getRangeAt(0);
            if (this.canvas.contains(range.commonAncestorContainer)) {
                const text = this._sanitizePlainText(range.toString()).trim();
                if (text.length > 0) {
                    const div = document.createElement('div');
                    div.appendChild(range.cloneContents());
                    return { text, html: div.innerHTML, sourceDoc };
                }
            }
        }

        const topEl = this._getCurrentTopElement();
        if (topEl && topEl.tagName.toLowerCase() !== 'figure') {
            const text = this._sanitizePlainText(topEl.innerText || topEl.textContent || '').trim();
            if (text.length > 0) {
                return { text, html: topEl.innerHTML, sourceDoc };
            }
        }

        return null;
    },

    // =========================================================================
    // [Layer C] 极简原生事件绑定 (100% 浏览器原生 Enter / Backspace / 选区)
    // =========================================================================
    hasFocus() {
        if (!this.canvas) return false;
        return this.canvas.contains(document.activeElement) || document.activeElement === this.canvas;
    },

    onChange(callback) {
        this.onChangeCallback = callback;
    },

    hideBlockControls() {},

    _getCurrentTopElement() {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return this.activeBlock;
        let node = sel.anchorNode;
        if (!node || !this.canvas.contains(node)) return this.activeBlock;
        if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
        while (node && node.parentElement !== this.canvas) {
            node = node.parentElement;
        }
        return (node && node !== this.canvas) ? node : this.activeBlock;
    },

    _triggerChange() {
        if (this.isReadOnly) return;
        this._recordHistoryDebounced();
        if (this.onChangeCallback) {
            this.onChangeCallback(this.getContent());
        }
    },

    _genBlockId() {
        return 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
    },

    _saveCurrentRange() {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!this.canvas || !this.canvas.contains(range.commonAncestorContainer)) return;

        this.lastSavedRange = range.cloneRange();
        if (!range.collapsed) {
            // 持久记住非空选区：无论手机端找按钮花了几秒，选中的文字都绝不丢失！
            this.lastNonEmptyRange = range.cloneRange();
        }
        const topEl = this._getCurrentTopElement();
        if (topEl) this.activeBlock = topEl;
    },

    _restoreSavedRange() {
        if (this.lastSavedRange && this.canvas.contains(this.lastSavedRange.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(this.lastSavedRange);
            return true;
        }
        return false;
    },

    _focusElement(el, toStart = false) {
        if (!el) return;
        try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
        const sel = window.getSelection();
        if (sel) {
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(toStart);
            sel.removeAllRanges();
            sel.addRange(range);
            this._saveCurrentRange();
        }
    },

    _bindCanvasEvents() {
        this.canvas.addEventListener('mouseup', () => this._saveCurrentRange());
        this.canvas.addEventListener('touchend', () => setTimeout(() => this._saveCurrentRange(), 30), { passive: true });
        document.addEventListener('selectionchange', () => this._saveCurrentRange(true));

        this.canvas.addEventListener('input', () => {
            this._saveCurrentRange();
            this._triggerChange();
        });

        this.canvas.addEventListener('keydown', (e) => {
            if (this.isReadOnly) return;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) this.redo();
                else this.undo();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                this.redo();
                return;
            }

            // 代码块内 Tab 插入 4 空格；其余 Enter / Backspace / Delete 100% 浏览器原生处理！
            if (e.key === 'Tab') {
                const sel = window.getSelection();
                const node = sel?.anchorNode;
                const insidePre = node && (node.nodeType === 1 ? node.closest('pre') : node.parentElement?.closest('pre'));
                if (insidePre) {
                    e.preventDefault();
                    document.execCommand('insertText', false, '    ');
                    this._triggerChange();
                }
            }
        });
    },

    // =========================================================================
    // 文档读写、历史栈与基础辅助接口
    // =========================================================================
    setContent(content, lang = 'markdown') {
        if (!this.canvas) return;
        this.setLanguage(lang);
        this.canvas.innerHTML = '';
        this.lastSavedRange = null;
        this.activeBlock = null;

        if (this.container) this.container.scrollTop = 0;

        const raw = this._sanitizePlainText(content || '').trim();

        if (lang !== 'markdown') {
            this.canvas.appendChild(this.createBlockElement('pre', content || ''));
            this._resetHistory();
            this.handlePreviewLayout(lang);
            return;
        }

        if (!raw) {
            this.canvas.appendChild(this.createBlockElement('p', ''));
            this._resetHistory();
            this.handlePreviewLayout(lang);
            return;
        }

        let htmlToParse = raw;
        const isAlreadyHtml = raw.includes('data-block-id=') || /^<(p|h[1-6]|details|figure|blockquote|pre|ul|ol|div)\b/i.test(raw);
        if (!isAlreadyHtml && typeof marked !== 'undefined') {
            htmlToParse = marked.parse(raw);
        }

        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlToParse;

        Array.from(tempDiv.childNodes).forEach(node => {
            if (this._isNodeEffectivelyEmpty(node)) return;

            if (node.nodeType === Node.TEXT_NODE) {
                this.canvas.appendChild(this.createBlockElement('p', node.textContent.trim()));
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const tag = node.tagName.toLowerCase();
            const existingId = node.getAttribute('data-block-id') || this._genBlockId();
            const existingUpdated = node.getAttribute('data-updated') || Date.now().toString();

            if (tag === 'figure' || (tag === 'p' && node.querySelector('img') && node.innerText.trim() === '')) {
                const imgEl = node.querySelector('img');
                const capEl = node.querySelector('figcaption');
                if (imgEl) {
                    let src = imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '';
                    let displaySrc = src;
                    if (src.startsWith('images/')) {
                        displaySrc = (typeof ClipboardManager !== 'undefined' && ClipboardManager.imageCache[src])
                            ? ClipboardManager.imageCache[src]
                            : 'notes/' + src;
                    }
                    this.canvas.appendChild(this.createBlockElement('figure', {
                        src: displaySrc,
                        dataSrc: src,
                        alt: imgEl.alt || '',
                        caption: capEl ? capEl.innerHTML : (imgEl.alt || '添加图片注释...')
                    }, existingId, existingUpdated));
                    return;
                }
            }

            if (tag === 'details') {
                const sumEl = node.querySelector('summary');
                const bodyEl = node.querySelector('.details-body');
                let bodyHTML = bodyEl ? bodyEl.innerHTML : '';
                if (!bodyEl) {
                    const clone = node.cloneNode(true);
                    clone.querySelector('summary')?.remove();
                    bodyHTML = clone.innerHTML;
                }
                const detBlock = this.createBlockElement('details', {
                    summary: sumEl ? this._cleanBlockInnerHtml(sumEl.innerHTML) : '折叠标题',
                    body: this._cleanBlockInnerHtml(bodyHTML) || '<p>折叠内容...</p>'
                }, existingId, existingUpdated);
                if (!node.hasAttribute('open')) detBlock.removeAttribute('open');
                this.canvas.appendChild(detBlock);
            } else if (tag === 'pre') {
                node.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
                const codeText = (node.textContent || '').replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
                this.canvas.appendChild(this.createBlockElement('pre', codeText, existingId, existingUpdated));
            } else if (['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'ul', 'ol'].includes(tag)) {
                const cleanedInner = (tag === 'ul' || tag === 'ol') ? node.innerHTML : this._cleanBlockInnerHtml(node.innerHTML);
                if (cleanedInner) {
                    this.canvas.appendChild(this.createBlockElement(tag, cleanedInner, existingId, existingUpdated));
                }
            } else {
                const cleanedInner = this._cleanBlockInnerHtml(node.innerHTML);
                if (cleanedInner) {
                    this.canvas.appendChild(this.createBlockElement('p', cleanedInner, existingId, existingUpdated));
                }
            }
        });

        if (this.canvas.children.length === 0) {
            this.canvas.appendChild(this.createBlockElement('p', ''));
        }

        this._resetHistory();
        this.handlePreviewLayout(lang);
        requestAnimationFrame(() => { if (this.container) this.container.scrollTop = 0; });
    },

    getContent() {
        if (!this.canvas) return '';
        if (this.currentLanguage !== 'markdown') return this.canvas.textContent;

        const cloneCanvas = this.canvas.cloneNode(true);
        cloneCanvas.querySelectorAll('[contenteditable]').forEach(ce => ce.removeAttribute('contenteditable'));
        cloneCanvas.querySelectorAll('img[data-src]').forEach(img => {
            img.setAttribute('src', img.getAttribute('data-src'));
        });

        // 若用户在整纸模式下直接敲入了裸文本节点，安全包裹为 <p> 保证保存结构干净
        const parts = [];
        Array.from(cloneCanvas.childNodes).forEach(node => {
            if (node.nodeType === Node.TEXT_NODE) {
                const t = this._sanitizePlainText(node.textContent).trim();
                if (t) parts.push(`<p>${t}</p>`);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                node.classList.remove('active-block');
                parts.push(node.outerHTML);
            }
        });
        return parts.join('\n\n');
    },

    setLanguage(lang) {
        this.currentLanguage = lang;
    },

    setSyntaxTheme(themeName) {
        this.syntaxTheme = themeName || 'default';
        if (this.canvas) this.canvas.setAttribute('data-syntax-theme', this.syntaxTheme);
    },

    _resetHistory() {
        this.historyStack = [this.canvas.innerHTML];
        this.historyIndex = 0;
    },

    _recordHistoryDebounced() {
        if (this.isRestoringHistory) return;
        clearTimeout(this.historyDebounceTimer);
        this.historyDebounceTimer = setTimeout(() => {
            const snapshot = this.canvas.innerHTML;
            if (this.historyStack[this.historyIndex] === snapshot) return;
            this.historyStack = this.historyStack.slice(0, this.historyIndex + 1);
            this.historyStack.push(snapshot);
            if (this.historyStack.length > 40) this.historyStack.shift();
            else this.historyIndex++;
        }, 350);
    },

    undo() {
        if (this.historyIndex > 0) {
            this.isRestoringHistory = true;
            this.historyIndex--;
            this.canvas.innerHTML = this.historyStack[this.historyIndex];
            this.isRestoringHistory = false;
            if (this.onChangeCallback) this.onChangeCallback(this.getContent());
        } else {
            Toast.show('已到达最初状态', 'info');
        }
    },

    redo() {
        if (this.historyIndex < this.historyStack.length - 1) {
            this.isRestoringHistory = true;
            this.historyIndex++;
            this.canvas.innerHTML = this.historyStack[this.historyIndex];
            this.isRestoringHistory = false;
            if (this.onChangeCallback) this.onChangeCallback(this.getContent());
        } else {
            Toast.show('已是最新状态', 'info');
        }
    },

    insertTextAtCursor(text) {
        if (this.isReadOnly) return;
        const cleanText = this._sanitizePlainText(text);

        if (!this._restoreSavedRange()) {
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0 || !this.canvas.contains(sel.anchorNode)) {
                this._focusElement(this.canvas, false);
            }
        }

        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            const textNode = document.createTextNode(cleanText);
            range.insertNode(textNode);

            if (cleanText.length === 2 && ['【】', '「」', '《》', '（）', '［］', '｛｝', '『』', '〖〗', '〔〕'].includes(cleanText)) {
                range.setStart(textNode, 1);
                range.setEnd(textNode, 1);
            } else {
                range.setStartAfter(textNode);
                range.setEndAfter(textNode);
            }
            sel.removeAllRanges();
            sel.addRange(range);
            this._saveCurrentRange();
            this._triggerChange();
        }
    },

    replaceSelection(text) {
        this.insertPlainTextSafe(text);
    },

    findAndReplace(targetStr, replaceStr) {
        if (!this.canvas) return;
        const imgMarkdownMatch = replaceStr.match(/!\[.*?\]\((.*?)\)/);
        if (targetStr.startsWith('![正在上传') && imgMarkdownMatch) {
            const relPath = imgMarkdownMatch[1];
            const displaySrc = (typeof ClipboardManager !== 'undefined' && ClipboardManager.imageCache[relPath])
                ? ClipboardManager.imageCache[relPath]
                : 'notes/' + relPath;

            const children = this.canvas.children;
            for (const b of children) {
                if ((b.innerText || '').includes(targetStr)) {
                    const fig = this.createBlockElement('figure', {
                        src: displaySrc,
                        dataSrc: relPath,
                        caption: '添加图片注释...'
                    }, b.getAttribute('data-block-id'));
                    b.replaceWith(fig);
                    this._triggerChange();
                    return;
                }
            }
        }
        this.canvas.innerHTML = this.canvas.innerHTML.replace(targetStr, replaceStr);
        this._triggerChange();
    },

    selectAll() {
        if (!this.canvas) return;
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(this.canvas);
        selection.removeAllRanges();
        selection.addRange(range);
        Toast.show('已全选文档内容', 'success');
    },

    togglePreview() {
        if (!this.canvas) return '';
        const clone = this.canvas.cloneNode(true);
        clone.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
        return clone.innerHTML;
    },

    updatePreview() {
        const previewEl = document.getElementById('markdown-preview');
        if (previewEl && this.canvas) {
            previewEl.innerHTML = this.togglePreview();
        }
    },

    handlePreviewLayout(lang) {
        const toggleBtn = document.getElementById('btn-toggle-preview');
        if (toggleBtn) {
            toggleBtn.classList.toggle('d-none', lang !== 'markdown');
        }
        if (typeof ToolbarManager !== 'undefined') {
            ToolbarManager.updateForLanguage(lang);
        }
    }
};
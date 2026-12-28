// editor.js - 原生 HTML5 Block Canvas 核心引擎 (v2.5.3 跟随菜单内嵌直觉式多色荧光笔版)
const EditorManager = {
    container: null,
    canvas: null,
    blockToolbar: null,
    cornerDragHandle: null,
    activeBlock: null,
    draggedBlock: null,

    // 跨平台 Pointer 拖拽与边缘自动滚动状态机
    isPointerDragging: false,
    autoScrollRaf: null,
    autoScrollSpeed: 0,
    lastPointerY: 0,
    _dragAnchorY: 0,
    _dragAnchorScroll: 0,
    _prevPointerY: 0,
    _moveDir: 0,
    _lastSwapTime: 0,

    // 光标记忆锁 (支持 PC 鼠标与移动端水滴选区)
    lastSavedRange: null,
    _lastNonEmptyTime: 0,

    currentLanguage: 'markdown',
    syntaxTheme: 'default',
    isReadOnly: false,
    onChangeCallback: null,

    selectionAnchor: null,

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

        // 1. 创建 L1 终极画布容器 <article id="unidoc-canvas">
        this.canvas = document.createElement('article');
        this.canvas.id = 'unidoc-canvas';
        this.canvas.className = 'unidoc-canvas mx-auto';
        this.container.appendChild(this.canvas);

        // 2. 创建顶部跟随胶囊 (含内嵌多色荧光笔菜单) & 右下角专属 ⠿ 拖拽锚点
        this._createBlockControlPill();
        this._createCornerDragHandle();

        // 3. 绑定 C 层全局控制事件流
        this._bindCanvasEvents();
        
        this._bindBatchBarEvents();

        // 4. 初始化默认空段落块
        this.setContent('', 'markdown');

        window.EditorManager = this;
    },

    // =========================================================================
    // 🧱 [Layer A - 基础层]：文字内容预处理与净水管道 (Text Sanitization Foundation)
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

    sanitizeFormat() {
        if (!this.canvas || this.isReadOnly) return;
        const blocks = Array.from(this.canvas.querySelectorAll('.unidoc-block'));
        let removedCount = 0;

        blocks.forEach(b => {
            const tag = b.tagName.toLowerCase();
            if (tag === 'figure') return;
            if (this._isNodeEffectivelyEmpty(b) && this.canvas.children.length > 1) {
                b.remove();
                removedCount++;
            } else if (tag === 'pre') {
                const codeEl = b.querySelector('code');
                if (codeEl) codeEl.textContent = this._sanitizePlainText(codeEl.textContent);
            } else {
                b.innerHTML = this._cleanBlockInnerHtml(b.innerHTML);
            }
        });

        this.hideBlockControls();
        this._triggerChange();
        Toast.show(`🧼 A层文字净水完成！(已清除隐形编码与 ${removedCount} 个无效空块)`, 'success');
    },

    optimizePrompt() {
        if (!this.canvas || this.isReadOnly) return;
        const stopWordsRegex = /(请帮我|帮我|麻烦你|能不能|可不可以|请|的|了|啊|呢|吧|一下|那个|这个)/g;
        const targets = this.activeBlock ? [this.activeBlock] : Array.from(this.canvas.querySelectorAll('.unidoc-block'));
        targets.forEach(b => {
            if (b.tagName.toLowerCase() !== 'figure') {
                b.innerHTML = this._cleanBlockInnerHtml(b.innerHTML.replace(stopWordsRegex, ''));
            }
        });
        this._triggerChange();
        Toast.show('✨ Prompt 提纯完成！', 'success');
    },

    // =========================================================================
    // 🎨 [Layer B - 表现层]：原生 HTML <tags> 叠加与双向剥离引擎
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
            summary.setAttribute('contenteditable', String(!this.isReadOnly));
            summary.innerHTML = innerContent.summary || '点击展开/折叠标题';
            
            const body = document.createElement('div');
            body.className = 'details-body';
            body.setAttribute('contenteditable', String(!this.isReadOnly));
            body.innerHTML = innerContent.body || '<p>在此输入折叠收纳的详细内容...</p>';

            el.appendChild(summary);
            el.appendChild(body);

            } else if (tag === 'video-figure') {
            // 🌟 原生视频媒体块 <figure data-media-type="video"> (支持 MP4/WebM 直链 + YouTube/B站响应式内嵌播放)
            el = document.createElement('figure');
            el.setAttribute('contenteditable', 'false');
            el.setAttribute('data-media-type', 'video');
            const rawUrl = (innerContent.url || '').trim();
            if (rawUrl) el.setAttribute('data-video-url', rawUrl);

            const embedInfo = this._parseVideoEmbedInfo(rawUrl);
            if (embedInfo.type === 'iframe') {
                const ratioWrap = document.createElement('div');
                ratioWrap.className = 'ratio ratio-16x9 rounded overflow-hidden shadow-sm';
                const iframe = document.createElement('iframe');
                iframe.src = embedInfo.src;
                iframe.setAttribute('allowfullscreen', 'true');
                iframe.setAttribute('loading', 'lazy');
                iframe.style.border = '0';
                ratioWrap.appendChild(iframe);
                el.appendChild(ratioWrap);
            } else {
                const video = document.createElement('video');
                video.src = embedInfo.src;
                video.controls = true;
                video.preload = 'metadata';
                video.className = 'w-100 rounded shadow-sm';
                video.style.maxHeight = '460px';
                el.appendChild(video);
            }

            const caption = document.createElement('figcaption');
            caption.setAttribute('contenteditable', String(!this.isReadOnly));
            caption.innerHTML = innerContent.caption || '添加视频笔记或注释...';
            el.appendChild(caption);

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
                        console.warn('从独立数据仓库加载图片失败:', err.message);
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
            code.setAttribute('contenteditable', String(!this.isReadOnly));
            code.textContent = typeof innerContent === 'string' ? this._sanitizePlainText(innerContent) : '';
            el.appendChild(code);
        } else if (tag === 'ul' || tag === 'ol') {
            el = document.createElement(tag);
            el.setAttribute('contenteditable', String(!this.isReadOnly));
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
            el.setAttribute('contenteditable', String(!this.isReadOnly));
            el.innerHTML = typeof innerContent === 'string' ? innerContent : '';
        }

        el.classList.add('unidoc-block');
        el.setAttribute('data-block-id', id);
        el.setAttribute('data-updated', updated);
        return el;
    },

    convertBlockTag(block, targetTag) {
        if (!block || block.tagName.toLowerCase() === targetTag) return;
        const oldId = block.getAttribute('data-block-id');
        let plainHTML = '';

        const currentTag = block.tagName.toLowerCase();
        if (currentTag === 'details') {
            const sum = block.querySelector('summary')?.innerHTML || '';
            const body = block.querySelector('.details-body')?.innerHTML || '';
            plainHTML = `${sum}<br>${body}`;
        } else if (currentTag === 'pre') {
            plainHTML = (block.querySelector('code')?.textContent || block.textContent).replace(/\n/g, '<br>');
        } else if (currentTag === 'ul' || currentTag === 'ol') {
            plainHTML = Array.from(block.querySelectorAll('li')).map(li => li.innerHTML).join('<br>');
        } else {
            plainHTML = block.innerHTML;
        }

        let newBlock;
        if (targetTag === 'details') {
            const parts = plainHTML.split(/<br\s*\/?>|\n/);
            const firstLine = parts.shift() || '折叠标题';
            const restBody = parts.join('<br>') || '在此输入折叠内容...';
            newBlock = this.createBlockElement('details', { summary: firstLine, body: restBody }, oldId);
        } else if (targetTag === 'pre') {
            const temp = document.createElement('div');
            temp.innerHTML = plainHTML;
            temp.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
            newBlock = this.createBlockElement('pre', temp.textContent, oldId);
        } else {
            newBlock = this.createBlockElement(targetTag, plainHTML, oldId);
        }

        block.replaceWith(newBlock);
        this._focusBlock(newBlock, false);
        this._updatePillPosition(newBlock);
        this._triggerChange();
    },

    applyMarkdownFormat(formatType) {
        return this.applyTagEffect(formatType);
    },

    applyTagEffect(formatType) {
        if (this.isReadOnly) return;

        if (['h1', 'h2', 'h3', 'h4', 'h5', 'p', 'blockquote'].includes(formatType)) {
            const targetBlock = this.activeBlock || this.canvas.lastElementChild;
            if (targetBlock) {
                const currentTag = targetBlock.tagName.toLowerCase();
                this.convertBlockTag(targetBlock, currentTag === formatType ? 'p' : formatType);
            }
            return;
        }

        if (formatType === 'details') {
            const newDetails = this.createBlockElement('details', {
                summary: '点击展开/折叠标题',
                body: '<p>在此输入折叠收纳内容...</p>'
            });
            if (this.activeBlock) this.activeBlock.after(newDetails);
            else this.canvas.appendChild(newDetails);
            this._focusBlock(newDetails, false);
            this._triggerChange();
            return;
        }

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
            return Toast.show('请先在段落内选择文字或放置光标', 'info');
        }
        const range = selection.getRangeAt(0);
        if (!this.canvas.contains(range.commonAncestorContainer)) return;

        const selectedText = this._sanitizePlainText(range.toString());

        if (formatType === 'code' && (selectedText.includes('\n') || !selectedText)) {
            const codeBlock = this.createBlockElement('pre', selectedText || '// 在此输入代码');
            if (this.activeBlock) this.activeBlock.after(codeBlock);
            else this.canvas.appendChild(codeBlock);
            this._focusBlock(codeBlock, false);
            this._triggerChange();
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

    // 🌟 直觉式荧光笔 <mark> 标注与取消高亮引擎 (先选文字 ➔ 点选颜色标注；选文字 ➔ 点取消高亮还原)
    lockSelectionAndDismissNativeMenu() {
        this._saveCurrentRange();
        if (this.lastSavedRange) {
            this._lockedMarkRange = this.lastSavedRange.cloneRange();
        }
        // 在手机/平板触屏上，一旦选区快照已锁入内存，立即移除浏览器原生水滴选区，迫使 Android 系统立刻收起 {剪切|复制|全选} 悬浮菜单！
        if (window.innerWidth < 992) {
            setTimeout(() => {
                window.getSelection()?.removeAllRanges();
            }, 10);
        }
    },

    // 🌟 直觉式荧光笔 <mark> 标注与取消高亮引擎
    applyHighlightColor(color = '#ffe58f') {
        if (this.isReadOnly) return;

        // 优先恢复点击荧光笔按钮瞬间锁死的 _lockedMarkRange 快照
        if (this._lockedMarkRange && this.canvas.contains(this._lockedMarkRange.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(this._lockedMarkRange);
        } else {
            this._restoreSavedRange();
        }

        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return Toast.show('请先选中需要操作的文字内容', 'info');
        }
        const range = selection.getRangeAt(0);
        if (!this.canvas.contains(range.commonAncestorContainer)) return;

        // 1. 取消高亮 (color === null)
        if (!color) {
            const parentMark = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
                ? range.commonAncestorContainer.closest('mark')
                : range.commonAncestorContainer.parentElement?.closest('mark');

            if (parentMark && this.canvas.contains(parentMark)) {
                const textNode = document.createTextNode(parentMark.textContent);
                parentMark.replaceWith(textNode);
                this.activeBlock?.normalize();
                this._lockedMarkRange = null;
                this._triggerChange();
                Toast.show('🧹 已取消荧光笔标注', 'info');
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
                    this.activeBlock?.normalize();
                    this._lockedMarkRange = null;
                    this._triggerChange();
                    Toast.show('🧹 已取消选中区域的荧光笔标注', 'info');
                    return;
                }
            }
            return Toast.show('请先选中已高亮的文字再点击取消', 'info');
        }

        // 2. 如果选中的正好是一段已有的 <mark>（或者光标停在已有的 <mark> 里），直接更换它的荧光颜色
        const existingMark = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? range.commonAncestorContainer.closest('mark')
            : range.commonAncestorContainer.parentElement?.closest('mark');

        if (existingMark && this.canvas.contains(existingMark) && (range.collapsed || existingMark.textContent === range.toString().trim())) {
            existingMark.style.backgroundColor = color;
            existingMark.style.color = '#121212';
            this._saveCurrentRange();
            this._lockedMarkRange = this.lastSavedRange ? this.lastSavedRange.cloneRange() : null;
            this._triggerChange();
            Toast.show('🖍️ 已更新荧光笔颜色', 'success');
            return;
        }

        // 3. 对选中的文字进行荧光笔颜色标注
        const selectedText = this._sanitizePlainText(range.toString());
        if (!selectedText) {
            return Toast.show('请先选择文字内容，再点击荧光笔颜色', 'info');
        }

        const fragment = range.extractContents();
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(fragment);
        tempDiv.querySelectorAll('mark').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));

        const markEl = document.createElement('mark');
        markEl.style.backgroundColor = color;
        markEl.style.color = '#121212';
        while (tempDiv.firstChild) {
            markEl.appendChild(tempDiv.firstChild);
        }

        range.insertNode(markEl);
        range.selectNodeContents(markEl);
        selection.removeAllRanges();
        selection.addRange(range);
        this._saveCurrentRange();
        this._lockedMarkRange = this.lastSavedRange ? this.lastSavedRange.cloneRange() : null;
        if (window.innerWidth < 992) {
            // 涂完色后在手机上同样主动收起原生水滴，保持画面清爽
            setTimeout(() => window.getSelection()?.removeAllRanges(), 30);
        }
        this._triggerChange();
    },

    // =========================================================================
    // 🌟 右下角 3 枚圆形快捷按钮专属动作接口 (➕ 文字块 / 🖼️ 图片块 / 🎬 视频块)
    // =========================================================================
    appendNewContentBlock() {
        if (this.isReadOnly || !this.canvas) return;
        const newBlock = this.createBlockElement('p', '');
        if (this.activeBlock && this.canvas.contains(this.activeBlock)) {
            this.activeBlock.after(newBlock);
        } else {
            this.canvas.appendChild(newBlock);
        }
        newBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._focusBlock(newBlock, true);
        this._triggerChange();
    },

    // 🌟 v2.8.1 插入独立微型代码 / Mermaid 编辑窗口块 (彻底范围锁定，绝不嵌套)
    insertCodeWindowBlock(initialCode = '') {
        if (this.isReadOnly || !this.canvas) return;
        const cleanCode = initialCode ? this._sanitizePlainText(initialCode) : '// 在此编写代码或 Mermaid 流程图 (支持 Tab 缩进)...';
        const codeBlock = this.createBlockElement('pre', cleanCode);

        // 总是作为顶层独立 Block 插入，绝不允许嵌套在段落或其他块内部
        if (this.activeBlock && this.canvas.contains(this.activeBlock)) {
            this.activeBlock.after(codeBlock);
        } else {
            this.canvas.appendChild(codeBlock);
        }

        if (typeof CodeEnhancer !== 'undefined') {
            CodeEnhancer.enhanceCodeBlock(codeBlock);
        }

        codeBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._focusBlock(codeBlock, !initialCode);
        this._triggerChange();
        if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('INSERT_CODE_BLOCK');
    },
    // 🌟 v2.8.8 外部富文本语义洗净与即时成块引擎 (选项 A：洗掉所有脏 style/class/span，
    // 完整保留 <h1>~<h5>/<strong>/<em>/<ul>/<ol>/<pre>/<a> 并即时生成纯净 Block！)
    insertSanitizedHtmlBlocks(dirtyHtml) {
        if (!this.canvas || this.isReadOnly || !dirtyHtml) return false;

        const parser = new DOMParser();
        const doc = parser.parseFromString(dirtyHtml, 'text/html');
        const body = doc.body;
        if (!body) return false;

        // 1. 彻底销毁所有危险或无意义的外部垃圾节点
        body.querySelectorAll('script, style, meta, link, iframe, button, svg, input, noscript').forEach(el => el.remove());

        // 2. 递归清洗行内节点，只保留纯净的白名单语义标签 (<strong>, <em>, <code>, <a>, <mark>, <br>)，彻底扒光外部 style/class/id！
        const cleanInlineHtml = (containerEl) => {
            const walkClean = (node) => {
                if (node.nodeType === Node.TEXT_NODE) {
                    return this._sanitizePlainText(node.nodeValue).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                }
                if (node.nodeType !== Node.ELEMENT_NODE) return '';
                const tag = node.tagName.toLowerCase();
                if (tag === 'br') return '<br>';

                const childrenHtml = Array.from(node.childNodes).map(walkClean).join('');
                if (!childrenHtml && tag !== 'img') return '';

                if (tag === 'strong' || tag === 'b') return `<strong>${childrenHtml}</strong>`;
                if (tag === 'em' || tag === 'i') return `<em>${childrenHtml}</em>`;
                if (tag === 'code') return `<code>${childrenHtml}</code>`;
                if (tag === 'mark') return `<mark>${childrenHtml}</mark>`;
                if (tag === 'a') {
                    const href = node.getAttribute('href') || '';
                    if (/^(https?|unidoc):\/\//i.test(href)) {
                        return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="unidoc-auto-link">${childrenHtml}</a>`;
                    }
                    return childrenHtml;
                }
                // 其余外部杂牌标签 (<span>, <font>, <div> 等) 全部剥壳，只留内部干净文字与合法子标签！
                return childrenHtml;
            };
            return this._cleanBlockInnerHtml(Array.from(containerEl.childNodes).map(walkClean).join(''));
        };

        // 3. 扁平化提取所有顶层块级语义节点 (支持穿透外部网页的多层嵌套 <div>/<section>/<article>)
        const blockTags = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote', 'pre'];
        const extractedBlocks = [];

        const collectBlocks = (parentNode) => {
            let inlineBuffer = '';
            const flushInlineBuffer = () => {
                const cleaned = this._cleanBlockInnerHtml(inlineBuffer);
                if (cleaned && cleaned.replace(/<[^>]+>/g, '').trim().length > 0) {
                    extractedBlocks.push(this.createBlockElement('p', cleaned));
                }
                inlineBuffer = '';
            };

            Array.from(parentNode.childNodes).forEach(child => {
                if (child.nodeType === Node.TEXT_NODE) {
                    const txt = this._sanitizePlainText(child.nodeValue);
                    if (txt.trim()) inlineBuffer += txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    return;
                }
                if (child.nodeType !== Node.ELEMENT_NODE) return;

                const tag = child.tagName.toLowerCase();
                if (blockTags.includes(tag)) {
                    flushInlineBuffer();
                    if (tag === 'pre') {
                        child.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
                        const codeTxt = this._sanitizePlainText(child.textContent || '').trim();
                        if (codeTxt) extractedBlocks.push(this.createBlockElement('pre', codeTxt));
                    } else if (tag === 'ul' || tag === 'ol') {
                        const lis = Array.from(child.querySelectorAll(':scope > li'))
                            .map(li => cleanInlineHtml(li))
                            .filter(Boolean);
                        if (lis.length > 0) {
                            extractedBlocks.push(this.createBlockElement(tag, lis.map(html => `<li>${html}</li>`).join('')));
                        }
                    } else {
                        const mappedTag = (tag === 'h6') ? 'h5' : tag;
                        const inner = cleanInlineHtml(child);
                        if (inner) extractedBlocks.push(this.createBlockElement(mappedTag, inner));
                    }
                } else if (['div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'table', 'tbody', 'tr'].includes(tag)) {
                    // 穿透网页包裹层继续寻找内部的真实块级语义标签
                    flushInlineBuffer();
                    collectBlocks(child);
                } else {
                    // 行内标签归入行内缓冲
                    inlineBuffer += cleanInlineHtml({ childNodes: [child] });
                }
            });
            flushInlineBuffer();
        };

        collectBlocks(body);
        if (extractedBlocks.length === 0) return false;

        // 4. 将洗净后的原生块优雅插入画布 (如果当前块是空的 <p>，直接替换它，不留多余空行！)
        let insertAnchor = (this.activeBlock && this.canvas.contains(this.activeBlock))
            ? this.activeBlock
            : this.canvas.lastElementChild;

        const isAnchorEmptyP = insertAnchor
            && insertAnchor.tagName.toLowerCase() === 'p'
            && this._isNodeEffectivelyEmpty(insertAnchor);

        let lastInserted = null;
        if (isAnchorEmptyP) {
            const firstNew = extractedBlocks.shift();
            insertAnchor.replaceWith(firstNew);
            lastInserted = firstNew;
        } else {
            lastInserted = insertAnchor;
        }

        extractedBlocks.forEach(newBlock => {
            if (lastInserted) {
                lastInserted.after(newBlock);
                lastInserted = newBlock;
            } else {
                this.canvas.appendChild(newBlock);
                lastInserted = newBlock;
            }
        });

        // 5. 自动触发链接增强与代码块高亮徽标
        if (typeof LinkEnhancer !== 'undefined') LinkEnhancer.linkifyAllBlocks();
        if (typeof CodeEnhancer !== 'undefined') CodeEnhancer.enhanceAllCodeBlocks();

        if (lastInserted) {
            this._focusBlock(lastInserted, false);
        }
        this._triggerChange();
        return true;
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

        if (this.activeBlock && this.canvas.contains(this.activeBlock)) {
            this.activeBlock.after(figBlock);
        } else {
            this.canvas.appendChild(figBlock);
        }
        figBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._updatePillPosition(figBlock);
        this._triggerChange();
        Toast.show('🖼️ 已插入外部图片 Block', 'success');
    },

    insertExternalVideoBlock(url, captionText = '') {
        if (this.isReadOnly || !this.canvas || !url) return;
        const cleanUrl = this._sanitizePlainText(url).trim();
        const cleanCap = this._sanitizePlainText(captionText).trim() || '视频笔记注释...';

        const videoBlock = this.createBlockElement('video-figure', {
            url: cleanUrl,
            caption: cleanCap
        });

        if (this.activeBlock && this.canvas.contains(this.activeBlock)) {
            this.activeBlock.after(videoBlock);
        } else {
            this.canvas.appendChild(videoBlock);
        }
        videoBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._updatePillPosition(videoBlock);
        this._triggerChange();
        Toast.show('🎬 已创建视频 Block', 'success');
    },

    // 智能解析外部视频链接 (自动适配 YouTube / Bilibili / Vimeo 内嵌播放器 及 MP4/WebM 原生直链)
    _parseVideoEmbedInfo(url) {
        if (!url) return { type: 'video', src: '' };

        // 1. YouTube (youtube.com/watch?v=xxx 或 youtu.be/xxx 或 youtube.com/embed/xxx)
        const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
        if (ytMatch && ytMatch[1]) {
            return { type: 'iframe', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
        }

        // 2. Bilibili B站 (bilibili.com/video/BVxxx)
        const biliMatch = url.match(/bilibili\.com\/video\/(BV[a-zA-Z0-9]+)/i);
        if (biliMatch && biliMatch[1]) {
            return { type: 'iframe', src: `https://player.bilibili.com/player.html?bvid=${biliMatch[1]}&high_quality=1&danmaku=0` };
        }

        // 3. Vimeo (vimeo.com/123456)
        const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
        if (vimeoMatch && vimeoMatch[1]) {
            return { type: 'iframe', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
        }

        // 4. 若已经是 embed / player 的 iframe 地址
        if (url.includes('player.bilibili.com') || url.includes('youtube.com/embed/')) {
            return { type: 'iframe', src: url };
        }

        // 5. 默认作为 MP4 / WebM / Ogg 原生 HTML5 <video> 视频流直链处理
        return { type: 'video', src: url };
    },

    // =========================================================================
    // 🎮 [Layer C - 控制层]：JS 交互调度、物理拖拽、分割合并与 LLM 数据提取接口
    // =========================================================================
    hasFocus() {
        if (!this.canvas) return false;
        return this.canvas.contains(document.activeElement) || document.activeElement === this.canvas;
    },

    onChange(callback) {
        this.onChangeCallback = callback;
    },

    getActiveBlockPayload(targetBlock = null) {
        const block = targetBlock || this.activeBlock;
        if (!block) return null;
        const tag = block.tagName.toLowerCase();
        const clone = block.cloneNode(true);
        clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        return {
            blockId: block.getAttribute('data-block-id'),
            tag: tag,
            cleanText: this._sanitizePlainText(clone.textContent || '').trim(),
            rawHtml: block.outerHTML
        };
    },

    // 🌟 v2.8.2 复制当前块的跨文章内联 Hook 链接 (格式: unidoc://文件名#块ID)
    async copyActiveBlockHook() {
        if (!this.activeBlock) return;
        if (typeof AppState === 'undefined' || !AppState.currentFilePath) {
            return Toast.show('请先保存当前文档后再复制跨文章 Hook', 'warning');
        }
        const fileName = AppState.currentFilePath.replace(/^notes\//, '');
        const blockId = this.activeBlock.getAttribute('data-block-id');
        if (!blockId) return;

        const hookUrl = `unidoc://${encodeURIComponent(fileName)}#${blockId}`;
        try {
            await navigator.clipboard.writeText(hookUrl);
            Toast.show(`⚓ 已复制块 Hook！粘贴到任意文档即可跨文章瞬移至此块`, 'success');
            if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('HOOK_COPY');
        } catch (err) {
            Toast.show(`Hook 链接: ${hookUrl}`, 'info');
        }
    },

    // 🌟 跨文章瞬移到达后，平滑滚屏并金色闪烁高亮目标 Block
    scrollToBlockById(blockId) {
        if (!this.canvas || !blockId) return false;
        const target = this.canvas.querySelector(`.unidoc-block[data-block-id="${blockId}"]`);
        if (!target) return false;

        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.remove('hook-target-flash');
        void target.offsetWidth; // 强制重置动画
        target.classList.add('hook-target-flash');
        this._updatePillPosition(target);

        setTimeout(() => target.classList.remove('hook-target-flash'), 2400);
        return true;
    },

    _triggerChange() {
        if (this.isReadOnly) return;
        if (this.activeBlock) {
            this.activeBlock.setAttribute('data-updated', Date.now().toString());
        }
        this._recordHistoryDebounced();
        if (this.onChangeCallback) {
            this.onChangeCallback(this.getContent());
        }
    },

    _genBlockId() {
        return 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
    },

    _saveCurrentRange(fromSelectionChange = false) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!this.canvas || !this.canvas.contains(range.commonAncestorContainer)) return;

        if (range.collapsed && this.lastSavedRange && !this.lastSavedRange.collapsed) {
            if (!this.hasFocus() || (fromSelectionChange && (Date.now() - (this._lastNonEmptyTime || 0) < 1200))) {
                return;
            }
        }

        this.lastSavedRange = range.cloneRange();
        if (!range.collapsed) {
            this._lastNonEmptyTime = Date.now();
        }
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

    hideBlockControls() {
        this.blockToolbar?.classList.add('d-none');
        this.cornerDragHandle?.classList.add('d-none');
        this.canvas?.querySelectorAll('.unidoc-block.active-block').forEach(el => el.classList.remove('active-block'));
    },

    // ==========================================
    // 顶部悬浮块控制胶囊 (在【合并】按钮后面直接集成【🖍️ 荧光笔颜色 & 取消高亮】子菜单！)
    // ==========================================
    _createBlockControlPill() {
        const pill = document.createElement('div');
        pill.id = 'unidoc-block-pill';
        pill.className = 'unidoc-block-pill d-none';
        pill.setAttribute('contenteditable', 'false');
        pill.innerHTML = `
            <button type="button" class="pill-btn" data-pill-action="up" title="上移此块"><i class="fa-solid fa-arrow-up"></i></button>
            <button type="button" class="pill-btn" data-pill-action="down" title="下移此块"><i class="fa-solid fa-arrow-down"></i></button>
            
            <!-- 五级标题与标签类型切换子菜单 -->
            <div class="dropdown d-inline-block">
                <button type="button" class="pill-btn dropdown-toggle" data-bs-toggle="dropdown" title="切换 HTML 标签类型">
                    <span id="pill-current-tag" class="badge bg-primary-subtle text-primary-emphasis" style="font-size:10px;">P</span>
                </button>
                <ul class="dropdown-menu shadow-sm p-1" style="min-width: 155px; font-size: 12px; z-index: 1065;">
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="p"><i class="fa-solid fa-paragraph me-2 text-secondary"></i>段落 &lt;p&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="h1"><i class="fa-solid fa-heading me-2 text-primary"></i>一级标题 &lt;h1&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="h2"><i class="fa-solid fa-heading me-2 text-info"></i>二级标题 &lt;h2&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="h3"><i class="fa-solid fa-heading me-2 text-success"></i>三级标题 &lt;h3&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="h4"><i class="fa-solid fa-heading me-2 text-warning"></i>四级标题 &lt;h4&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="h5"><i class="fa-solid fa-heading me-2 text-secondary"></i>五级标题 &lt;h5&gt;</a></li>
                    <li><hr class="dropdown-divider my-1"></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="details"><i class="fa-solid fa-caret-right me-2 text-warning"></i>折叠收纳 &lt;details&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="blockquote"><i class="fa-solid fa-quote-left me-2 text-muted"></i>灵感引用 &lt;blockquote&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="ul"><i class="fa-solid fa-list-ul me-2 text-info"></i>无序列表 &lt;ul&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="ol"><i class="fa-solid fa-list-ol me-2 text-info"></i>有序列表 &lt;ol&gt;</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-convert-tag="pre"><i class="fa-solid fa-code me-2 text-danger"></i>代码块 &lt;pre&gt;</a></li>
                </ul>
            </div>

            <span class="border-end mx-1" style="height: 12px;"></span>

            <!-- ✂️ 分割段落子菜单 -->
            <div class="dropdown d-inline-block">
                <button type="button" class="pill-btn dropdown-toggle" data-bs-toggle="dropdown" title="分割段落菜单">
                    <i class="fa-solid fa-scissors text-info"></i>
                </button>
                <ul class="dropdown-menu shadow-sm p-1" style="min-width: 170px; font-size: 12px; z-index: 1065;">
                    <li><a class="dropdown-item rounded py-1" href="#" data-pill-action="split-up"><i class="fa-solid fa-arrow-up-from-bracket me-2 text-info"></i>向上分割 (拆至上方块)</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-pill-action="split-down"><i class="fa-solid fa-arrow-right-from-bracket fa-rotate-90 me-2 text-info"></i>向下分割 (拆至下方块)</a></li>
                </ul>
            </div>

            <!-- 🔗 合并段落子菜单 -->
            <div class="dropdown d-inline-block">
                <button type="button" class="pill-btn dropdown-toggle" data-bs-toggle="dropdown" title="合并段落菜单">
                    <i class="fa-solid fa-link text-warning"></i>
                </button>
                <ul class="dropdown-menu shadow-sm p-1" style="min-width: 170px; font-size: 12px; z-index: 1065;">
                    <li><a class="dropdown-item rounded py-1" href="#" data-pill-action="merge-up"><i class="fa-solid fa-angles-up me-2 text-warning"></i>向上合并 (并入上一块)</a></li>
                    <li><a class="dropdown-item rounded py-1" href="#" data-pill-action="merge-down"><i class="fa-solid fa-angles-down me-2 text-warning"></i>向下合并 (吸入下一块)</a></li>
                </ul>
            </div>

            <span class="border-end mx-1" style="height: 12px;"></span>
            <button type="button" class="pill-btn" data-pill-action="copy-hook" title="复制此块的跨文章内联 Hook 链接 (⚓)"><i class="fa-solid fa-anchor text-primary"></i></button>
            <button type="button" class="pill-btn" data-pill-action="add" title="在下方新建段落块 (Ctrl+Enter)"><i class="fa-solid fa-plus text-success"></i></button>
            <button type="button" class="pill-btn" data-pill-action="delete" title="删除此块"><i class="fa-solid fa-trash-can text-danger"></i></button>
        `;

        pill.addEventListener('pointerdown', (e) => {
            this._saveCurrentRange();
            if (!e.target.closest('.dropdown-toggle')) {
                e.preventDefault();
            }
        }, true);

        pill.querySelectorAll('[data-pill-action]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!this.activeBlock || this.isReadOnly) return;
                const action = btn.dataset.pillAction;
                if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('PILL_' + action.toUpperCase());
                if (action === 'up') this.moveBlock(this.activeBlock, -1);
                else if (action === 'down') this.moveBlock(this.activeBlock, 1);
                else if (action === 'split-up') this.splitActiveBlock('up');
                else if (action === 'split-down') this.splitActiveBlock('down');
                else if (action === 'merge-up') this.mergeBlock(this.activeBlock, 'up');
                else if (action === 'merge-down') this.mergeBlock(this.activeBlock, 'down');
                else if (action === 'copy-hook') this.copyActiveBlockHook();
                else if (action === 'add') {
                    const newBlock = this.createBlockElement('p', '');
                    this.activeBlock.after(newBlock);
                    this._focusBlock(newBlock, true);
                    this._triggerChange();
                } else if (action === 'delete') {
                    this.deleteBlock(this.activeBlock);
                }
            });
        });

        pill.querySelectorAll('[data-convert-tag]').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!this.activeBlock || this.isReadOnly) return;
                const targetTag = item.dataset.convertTag;
                this.convertBlockTag(this.activeBlock, targetTag);
            });
        });

        document.getElementById('sidebarOffcanvas')?.addEventListener('show.bs.offcanvas', () => {
            this.hideBlockControls();
        });

        document.addEventListener('hide.bs.modal', () => {
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
        });

        this.container.appendChild(pill);
        this.blockToolbar = pill;
    },

    _createCornerDragHandle() {
        const handle = document.createElement('div');
        handle.id = 'unidoc-corner-drag';
        handle.className = 'unidoc-corner-drag d-none';
        handle.setAttribute('contenteditable', 'false');
        handle.title = '按住上下丝滑拖拽此块';
        handle.innerHTML = '<i class="fa-solid fa-grip-vertical"></i>';

        handle.addEventListener('pointerdown', (e) => {
            if (!this.activeBlock || this.isReadOnly || this.currentLanguage !== 'markdown') return;
            e.preventDefault();
            e.stopPropagation();

            if (navigator.vibrate) {
                try { navigator.vibrate(18); } catch (err) {}
            }

            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }

            this.isPointerDragging = true;
            this.draggedBlock = this.activeBlock;
            this.lastPointerY = e.clientY;
            this._prevPointerY = e.clientY;
            this._moveDir = 0;

            this.container.classList.add('container-is-dragging');
            this.canvas.classList.add('canvas-is-dragging');
            this.draggedBlock.classList.add('block-lifted-dragging');
            handle.classList.add('is-dragging-handle');
            this.blockToolbar?.classList.add('d-none');

            this._dragAnchorScroll = this.container.scrollTop;
            const rect = this.draggedBlock.getBoundingClientRect();
            this._dragAnchorY = rect.top + rect.height * 0.65;

            this._updateDragPhysics(e.clientY);

            try { handle.setPointerCapture(e.pointerId); } catch (err) {}

            this._startAutoScrollLoop();
        });

        handle.addEventListener('pointermove', (e) => {
            if (!this.isPointerDragging || !this.draggedBlock) return;
            e.preventDefault();

            const dy = e.clientY - this._prevPointerY;
            if (Math.abs(dy) > 2) {
                this._moveDir = dy > 0 ? 1 : -1;
                this._prevPointerY = e.clientY;
            }
            this.lastPointerY = e.clientY;

            const containerRect = this.container.getBoundingClientRect();
            const edgeZone = Math.min(115, containerRect.height * 0.22);
            const distFromTop = e.clientY - containerRect.top;
            const distFromBottom = containerRect.bottom - e.clientY;

            if (distFromTop < edgeZone) {
                const ratio = Math.max(0.15, Math.min(1, (edgeZone - distFromTop) / edgeZone));
                this.autoScrollSpeed = -Math.round(4 + ratio * ratio * 18);
            } else if (distFromBottom < edgeZone) {
                const ratio = Math.max(0.15, Math.min(1, (edgeZone - distFromBottom) / edgeZone));
                this.autoScrollSpeed = Math.round(4 + ratio * ratio * 18);
            } else {
                this.autoScrollSpeed = 0;
            }

            this._updateDragPhysics(e.clientY);
        });

        const endPointerDrag = (e) => {
            if (!this.isPointerDragging) return;
            this.isPointerDragging = false;
            this.autoScrollSpeed = 0;
            if (this.autoScrollRaf) {
                cancelAnimationFrame(this.autoScrollRaf);
                this.autoScrollRaf = null;
            }

            handle.classList.remove('is-dragging-handle');
            this.container?.classList.remove('container-is-dragging');
            this.canvas?.classList.remove('canvas-is-dragging');
            if (e && e.pointerId !== undefined) {
                try { handle.releasePointerCapture(e.pointerId); } catch (err) {}
            }

            if (this.draggedBlock) {
                const finishedBlock = this.draggedBlock;
                this.draggedBlock = null;

                finishedBlock.style.transition = 'transform 0.16s cubic-bezier(0.2, 0, 0, 1)';
                finishedBlock.style.transform = 'translate3d(0, 0px, 0) scale(1)';
                finishedBlock.classList.remove('block-lifted-dragging');

                setTimeout(() => {
                    finishedBlock.style.transition = '';
                    finishedBlock.style.transform = '';
                    finishedBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    this._updatePillPosition(finishedBlock);
                }, 170);
                if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('BLOCK_DRAG_REORDER');
                this._triggerChange();
            }
        };

        handle.addEventListener('pointerup', endPointerDrag);
        handle.addEventListener('pointercancel', endPointerDrag);

        this.container.appendChild(handle);
        this.cornerDragHandle = handle;
    },

    _startAutoScrollLoop() {
        const step = () => {
            if (!this.isPointerDragging) return;
            if (this.autoScrollSpeed !== 0 && this.container && this.draggedBlock) {
                const prevScroll = this.container.scrollTop;
                this.container.scrollTop += this.autoScrollSpeed;
                if (this.container.scrollTop !== prevScroll) {
                    this._updateDragPhysics(this.lastPointerY);
                }
            }
            this.autoScrollRaf = requestAnimationFrame(step);
        };
        if (this.autoScrollRaf) cancelAnimationFrame(this.autoScrollRaf);
        this.autoScrollRaf = requestAnimationFrame(step);
    },

    _updateDragPhysics(clientY) {
        if (!this.draggedBlock || !this.canvas) return;

        const prev = this.draggedBlock.previousElementSibling;
        const next = this.draggedBlock.nextElementSibling;
        const isFirstBlock = !prev || !prev.classList.contains('unidoc-block');
        const isLastBlock = !next || !next.classList.contains('unidoc-block');

        if (isFirstBlock && this.autoScrollSpeed < 0) this.autoScrollSpeed = 0;
        if (isLastBlock && this.autoScrollSpeed > 0) this.autoScrollSpeed = 0;

        const effectiveDir = this.autoScrollSpeed !== 0
            ? (this.autoScrollSpeed > 0 ? 1 : -1)
            : this._moveDir;

        const now = performance.now();
        if (now - this._lastSwapTime >= 75) {
            if (effectiveDir === -1 && !isFirstBlock) {
                const prevRect = prev.getBoundingClientRect();
                const threshold = Math.min(24, Math.max(15, prevRect.height * 0.2));
                if (clientY < (prevRect.bottom - threshold)) {
                    this._flipSwapBlocks(prev, 'before', now);
                }
            } else if (effectiveDir === 1 && !isLastBlock) {
                const nextRect = next.getBoundingClientRect();
                const threshold = Math.min(24, Math.max(15, nextRect.height * 0.2));
                if (clientY > (nextRect.top + threshold)) {
                    this._flipSwapBlocks(next, 'after', now);
                }
            }
        }

        this.draggedBlock.style.transform = 'none';
        const naturalRect = this.draggedBlock.getBoundingClientRect();
        const containerRect = this.container.getBoundingClientRect();
        const naturalAnchorOnScreen = naturalRect.top + naturalRect.height * 0.65;

        const safeClientY = Math.max(containerRect.top + 24, Math.min(containerRect.bottom - 16, clientY));
        let exactDeltaY = safeClientY - naturalAnchorOnScreen;

        const latestPrev = this.draggedBlock.previousElementSibling;
        const latestNext = this.draggedBlock.nextElementSibling;
        if (!latestPrev || !latestPrev.classList.contains('unidoc-block')) {
            exactDeltaY = Math.max(-12, exactDeltaY);
        }
        if (!latestNext || !latestNext.classList.contains('unidoc-block')) {
            exactDeltaY = Math.min(12, exactDeltaY);
        }

        this.draggedBlock.style.transform = `translate3d(0, ${exactDeltaY}px, 0) scale(1.02)`;
        this._positionCornerHandleOnly(this.draggedBlock);
    },

    _flipSwapBlocks(neighborBlock, insertPos, timestamp) {
        this._lastSwapTime = timestamp;

        neighborBlock.style.transition = 'none';
        neighborBlock.style.transform = '';
        const neighborOldRect = neighborBlock.getBoundingClientRect();
        const savedScrollTop = this.container.scrollTop;

        if (insertPos === 'before') {
            neighborBlock.before(this.draggedBlock);
        } else {
            neighborBlock.after(this.draggedBlock);
        }

        if (this.container.scrollTop !== savedScrollTop) {
            this.container.scrollTop = savedScrollTop;
        }

        const neighborNewRect = neighborBlock.getBoundingClientRect();
        const neighborDeltaY = neighborOldRect.top - neighborNewRect.top;
        if (Math.abs(neighborDeltaY) > 2) {
            neighborBlock.style.transform = `translate3d(0, ${neighborDeltaY}px, 0)`;
            void neighborBlock.offsetHeight;
            neighborBlock.style.transition = 'transform 0.16s cubic-bezier(0.2, 0, 0, 1)';
            neighborBlock.style.transform = 'translate3d(0, 0px, 0)';
        }
    },

    _positionCornerHandleOnly(block) {
        if (!block || !this.cornerDragHandle) return;
        const containerRect = this.container.getBoundingClientRect();
        const blockRect = block.getBoundingClientRect();
        const handleTop = blockRect.bottom - containerRect.top + this.container.scrollTop - 28;
        const handleLeft = blockRect.right - containerRect.left - 28;
        this.cornerDragHandle.style.top = `${Math.max(4, handleTop)}px`;
        this.cornerDragHandle.style.left = `${Math.max(12, handleLeft)}px`;
    },

    _updatePillPosition(block) {
        if (!block || !this.blockToolbar || this.isReadOnly || this.currentLanguage !== 'markdown') {
            this.blockToolbar?.classList.add('d-none');
            this.cornerDragHandle?.classList.add('d-none');
            return;
        }
        this.activeBlock = block;
        this.canvas.querySelectorAll('.unidoc-block.active-block').forEach(el => el.classList.remove('active-block'));
        block.classList.add('active-block');

        const tagBadge = document.getElementById('pill-current-tag');
        if (tagBadge) {
            tagBadge.innerText = block.tagName.toUpperCase();
        }

        const containerRect = this.container.getBoundingClientRect();
        const blockRect = block.getBoundingClientRect();
        const scrollTop = this.container.scrollTop;

        if (!this.isPointerDragging) {
            // 如果当前激活的块已经完全滚出了可视区域（顶边在视口底边下面，或底边在视口顶边上面），则暂时隐藏菜单避免悬空
            const isBlockInView = (blockRect.bottom > containerRect.top + 10) && (blockRect.top < containerRect.bottom - 10);
            if (!isBlockInView) {
                this.blockToolbar.classList.add('d-none');
            } else {
                this.blockToolbar.classList.remove('d-none');
                const sel = window.getSelection();
                const hasActiveTextSelection = sel && sel.rangeCount > 0 && !sel.isCollapsed && block.contains(sel.anchorNode);

                // 计算该块在滚动容器内的绝对顶部和底部坐标
                const blockAbsTop = blockRect.top - containerRect.top + scrollTop;
                const blockAbsBottom = blockRect.bottom - containerRect.top + scrollTop;

                // 计算当前可视视口的安全上下边界（顶部留 8px 呼吸，底部避开底部正中 [➕] 按钮留 72px）
                const visibleMinTop = scrollTop + 8;
                const visibleMaxTop = scrollTop + containerRect.height - 76;

                let desiredTop;
                if (window.innerWidth < 768 && hasActiveTextSelection) {
                    // 移动端长按选字：优先放在块下方避开 Android 系统菜单，但绝不掉出屏幕底边！
                    desiredTop = Math.min(blockAbsBottom + 6, visibleMaxTop);
                } else {
                    // 常规及大块滑动模式：默认贴在块上方 (blockAbsTop - 32)，
                    // 若大块顶边已滚出屏幕上方，则自动“吸顶”在可视区最上方 (visibleMinTop)，随你往下滑动一直跟手，直到块底边！
                    const naturalTop = blockAbsTop - 32;
                    const maxAllowedInBlock = Math.max(naturalTop, blockAbsBottom - 34);
                    desiredTop = Math.max(visibleMinTop, Math.min(naturalTop, visibleMaxTop));
                    // 确保吸顶时不会超过当前大块的底边
                    desiredTop = Math.min(desiredTop, maxAllowedInBlock);
                }

                const leftOffset = Math.max(12, blockRect.left - containerRect.left);
                this.blockToolbar.style.top = `${Math.max(4, desiredTop)}px`;
                this.blockToolbar.style.left = `${leftOffset}px`;
            }
        }

        if (this.cornerDragHandle) {
            this.cornerDragHandle.classList.remove('d-none');
            this._positionCornerHandleOnly(block);
        }
    },

    splitActiveBlock(direction = 'down') {
        const block = this.activeBlock;
        if (!block || this.isReadOnly) return;
        const tag = block.tagName.toLowerCase();
        if (!['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'blockquote'].includes(tag)) {
            return Toast.show('当前块类型不支持直接切分，请先转为普通段落 <p>', 'info');
        }

        this._restoreSavedRange();
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !block.contains(sel.anchorNode)) {
            return Toast.show('请先在段落内点击要分割的光标位置，或涂黑选中要拆出的文字', 'info');
        }

        const range = sel.getRangeAt(0);
        const selectedText = range.toString().trim();

        if (selectedText.length > 0) {
            const fragment = range.extractContents();
            const tempDiv = document.createElement('div');
            tempDiv.appendChild(fragment);
            const newBlock = this.createBlockElement('p', this._cleanBlockInnerHtml(tempDiv.innerHTML));

            if (direction === 'up') block.before(newBlock);
            else block.after(newBlock);

            this._focusBlock(newBlock, false);
            this._triggerChange();
            Toast.show(direction === 'up' ? '⬆️ 已将选中文字剥离至上方新块' : '⬇️ 已将选中文字剥离至下方新块', 'success');
        } else {
            if (direction === 'up') {
                const headRange = document.createRange();
                headRange.setStartBefore(block.firstChild || block);
                headRange.setEnd(range.startContainer, range.startOffset);

                const headFragment = headRange.extractContents();
                const tempDiv = document.createElement('div');
                tempDiv.appendChild(headFragment);

                const extractedHTML = this._cleanBlockInnerHtml(tempDiv.innerHTML);
                block.innerHTML = this._cleanBlockInnerHtml(block.innerHTML);

                if (!extractedHTML && !block.innerHTML) return;

                const newBlock = this.createBlockElement('p', extractedHTML || '');
                block.before(newBlock);
                this._focusBlock(block, true);
                this._triggerChange();
                Toast.show('⬆️ 已将光标前的内容分割至上方新块', 'success');
            } else {
                const tailRange = document.createRange();
                tailRange.setStart(range.startContainer, range.startOffset);
                tailRange.setEndAfter(block.lastChild || block);

                const tailFragment = tailRange.extractContents();
                const tempDiv = document.createElement('div');
                tempDiv.appendChild(tailFragment);

                const extractedHTML = this._cleanBlockInnerHtml(tempDiv.innerHTML);
                block.innerHTML = this._cleanBlockInnerHtml(block.innerHTML);

                if (!extractedHTML && !block.innerHTML) return;

                const newBlock = this.createBlockElement('p', extractedHTML || '');
                block.after(newBlock);
                this._focusBlock(newBlock, true);
                this._triggerChange();
                Toast.show('⬇️ 已将光标后的内容分割至下方新块', 'success');
            }
        }
    },

    mergeBlock(block, direction = 'up') {
        if (!block || this.isReadOnly) return;

        if (direction === 'down') {
            const next = block.nextElementSibling;
            if (!next || !next.classList.contains('unidoc-block')) {
                return Toast.show('下方没有可合并的相邻块', 'info');
            }
            return this._executeMerge(block, next, '⬇️ 已将下方段落合并入当前块');
        } else {
            const prev = block.previousElementSibling;
            if (!prev || !prev.classList.contains('unidoc-block')) {
                return Toast.show('上方没有可合并的相邻块', 'info');
            }
            return this._executeMerge(prev, block, '⬆️ 已将当前块并入上方段落');
        }
    },

    _executeMerge(targetBlock, sourceBlock, successMsg) {
        const targetTag = targetBlock.tagName.toLowerCase();
        const sourceTag = sourceBlock.tagName.toLowerCase();

        if (targetTag === 'figure' || sourceTag === 'figure') {
            return Toast.show('图片媒体块不支持与文字块直接合并', 'warning');
        }

        // 🌟 记录合并前的精确滚动位置，防止合并超大块时视口意外回弹！
        const savedScrollTop = this.container ? this.container.scrollTop : 0;

        const sourceContent = sourceTag === 'details'
            ? (sourceBlock.querySelector('summary')?.innerHTML + '<br>' + sourceBlock.querySelector('.details-body')?.innerHTML)
            : (sourceTag === 'pre' ? sourceBlock.textContent : sourceBlock.innerHTML);

        if (targetTag === 'details') {
            const body = targetBlock.querySelector('.details-body');
            if (body) body.innerHTML += `<br>${sourceContent}`;
        } else if (targetTag === 'pre') {
            const code = targetBlock.querySelector('code');
            if (code) code.textContent += `\n${sourceBlock.textContent}`;
        } else if ((targetTag === 'ul' || targetTag === 'ol') && (sourceTag === 'ul' || sourceTag === 'ol')) {
            targetBlock.innerHTML += sourceBlock.innerHTML;
        } else {
            targetBlock.innerHTML = targetBlock.innerHTML
                ? `${targetBlock.innerHTML}<br>${sourceContent}`
                : sourceContent;
        }

        sourceBlock.remove();
        this._focusBlock(targetBlock, false);

        // 🌟 立即并在下一帧强制恢复合并前的滚动条位置，确保视野稳如泰山 0 回弹！
        if (this.container) {
            this.container.scrollTop = savedScrollTop;
            requestAnimationFrame(() => {
                if (this.container) this.container.scrollTop = savedScrollTop;
                this._updatePillPosition(targetBlock);
            });
        }

        this._triggerChange();
        Toast.show(successMsg, 'success');
    },

    // 🌟 v2.6.3 顶部工具栏一键合并：将画布中所有文字类块合并为一个完整段落块（安全保留图片/视频 <figure>、折叠块 <details> 与代码块 <pre>）
    mergeAllTextBlocks() {
        if (!this.canvas || this.isReadOnly) return;
        if (this.currentLanguage !== 'markdown') {
            return Toast.show('当前非笔记块模式，无需合并', 'info');
        }

        const allBlocks = Array.from(this.canvas.querySelectorAll('.unidoc-block'));
        // 筛选出所有文字类块 (p, h1~h5, blockquote, ul, ol)
        const textTags = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'ul', 'ol'];
        const textBlocks = allBlocks.filter(b => textTags.includes(b.tagName.toLowerCase()));

        if (textBlocks.length <= 1) {
            return Toast.show('当前所有文字已经是一个整体块，无需合并', 'info');
        }

        const mergedParts = [];
        textBlocks.forEach(b => {
            const tag = b.tagName.toLowerCase();
            let piece = '';
            if (tag === 'ul' || tag === 'ol') {
                piece = Array.from(b.querySelectorAll('li')).map(li => this._cleanBlockInnerHtml(li.innerHTML)).filter(Boolean).join('<br>');
            } else {
                piece = this._cleanBlockInnerHtml(b.innerHTML);
            }
            if (piece) mergedParts.push(piece);
        });

        if (mergedParts.length === 0) return;

        // 保留第一个文字块的 DOM 位置，将合并后的完整文字注入其中，并移除其余碎片文字块
        const firstBlock = textBlocks[0];
        const mergedBlock = this.createBlockElement('p', mergedParts.join('<br><br>'), firstBlock.getAttribute('data-block-id'));
        firstBlock.replaceWith(mergedBlock);

        for (let i = 1; i < textBlocks.length; i++) {
            textBlocks[i].remove();
        }

        this._focusBlock(mergedBlock, false);
        this._triggerChange();
        Toast.show(`🧩 已一键将 ${textBlocks.length} 个文字块合并为 1 个整体块！(按 Ctrl+Z 可撤销)`, 'success');
    },

    moveBlock(block, direction) {
        if (!block) return;
        if (direction === -1 && block.previousElementSibling) {
            block.parentNode.insertBefore(block, block.previousElementSibling);
        } else if (direction === 1 && block.nextElementSibling) {
            block.parentNode.insertBefore(block.nextElementSibling, block);
        } else {
            return;
        }
        block.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        this._updatePillPosition(block);
        this._triggerChange();
    },

    deleteBlock(block) {
        if (!block) return;
        const prev = block.previousElementSibling;
        const next = block.nextElementSibling;
        block.remove();

        if (this.canvas.children.length === 0) {
            const emptyP = this.createBlockElement('p', '');
            this.canvas.appendChild(emptyP);
            this._focusBlock(emptyP, true);
        } else if (prev) {
            this._focusBlock(prev, false);
        } else if (next) {
            this._focusBlock(next, true);
        }
        this._triggerChange();
    },

    _focusBlock(block, toStart = false) {
        if (!block) return;
        let target = block;
        const tag = block.tagName.toLowerCase();
        if (tag === 'details') {
            target = block.querySelector('summary') || block;
        } else if (tag === 'pre') {
            target = block.querySelector('code') || block;
        } else if (tag === 'figure') {
            target = block.querySelector('figcaption') || block;
        }

        try {
            target.focus({ preventScroll: true });
        } catch (e) {
            target.focus();
        }
        const selection = window.getSelection();
        if (selection && target.getAttribute('contenteditable') === 'true') {
            const range = document.createRange();
            range.selectNodeContents(target);
            range.collapse(toStart);
            selection.removeAllRanges();
            selection.addRange(range);
            this._saveCurrentRange();
        }
        this._updatePillPosition(block);
    },

    _bindCanvasEvents() {
        this.canvas.addEventListener('focusin', (e) => {
            const block = e.target.closest('.unidoc-block');
            if (block && !this.isPointerDragging) {
                this._updatePillPosition(block);
                this._saveCurrentRange();
            }
        });

        this.canvas.addEventListener('mouseup', () => this._saveCurrentRange());
        this.canvas.addEventListener('touchend', () => setTimeout(() => this._saveCurrentRange(), 30), { passive: true });

        document.addEventListener('selectionchange', () => {
            if (!this.isPointerDragging) {
                this._saveCurrentRange(true);
                if (window.innerWidth < 768 && this.activeBlock && !this.blockToolbar?.classList.contains('d-none')) {
                    this._updatePillPosition(this.activeBlock);
                }
            }
        });

        this.canvas.addEventListener('keyup', (e) => {
            if (e.key === 'Escape') {
                this.hideBlockControls();
                if (document.activeElement && typeof document.activeElement.blur === 'function') {
                    document.activeElement.blur();
                }
                return;
            }
            this._saveCurrentRange();
        });

        this.canvas.addEventListener('click', (e) => {
            if (this.isMultiSelectMode) {
                e.preventDefault();
                e.stopPropagation();
            const block = e.target.closest('.unidoc-block');
            if (block) {
                block.classList.toggle('batch-selected');
                this._updateBatchBarCount();
                }
            return;
            }
            const block = e.target.closest('.unidoc-block');
            if (block) {
                this._updatePillPosition(block);
                this._saveCurrentRange();
            } else if (e.target === this.canvas) {
                this.hideBlockControls();
            }
        });

        this.container.addEventListener('scroll', () => {
            if (this.activeBlock && !this.isPointerDragging && this.canvas.contains(this.activeBlock)) {
                this._updatePillPosition(this.activeBlock);
            }
        }, { passive: true });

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

            if (this.currentLanguage !== 'markdown') return;

            const block = e.target.closest('.unidoc-block');
            if (!block) return;
            const tag = block.tagName.toLowerCase();

            // 🌟 代码块 <pre> 专属保护：按 Tab 键插入 4 个空格缩进，绝不跳出编辑窗口！
            if (tag === 'pre' && e.key === 'Tab') {
                e.preventDefault();
                document.execCommand('insertText', false, '    ');
                this._triggerChange();
                return;
            }

            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                const newP = this.createBlockElement('p', '');
                block.after(newP);
                this._focusBlock(newP, true);
                this._triggerChange();
                return;
            }

            if (e.key === 'Enter' && !e.shiftKey) {
                if (tag === 'details' && e.target.tagName.toLowerCase() === 'summary') {
                    e.preventDefault();
                    block.setAttribute('open', '');
                    const body = block.querySelector('.details-body');
                    if (body) body.focus();
                    return;
                }
                if (['h1', 'h2', 'h3', 'h4', 'h5'].includes(tag)) {
                    e.preventDefault();
                    const newP = this.createBlockElement('p', '');
                    block.after(newP);
                    this._focusBlock(newP, true);
                    this._triggerChange();
                    return;
                }
                if (tag === 'p' || tag === 'blockquote') {
                    e.preventDefault();
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0) {
                        const range = sel.getRangeAt(0);
                        range.deleteContents();

                        const tailCheckRange = document.createRange();
                        tailCheckRange.setStart(range.endContainer, range.endOffset);
                        tailCheckRange.setEndAfter(block.lastChild || block);
                        const hasVisibleTail = tailCheckRange.toString().trim().length > 0 ||
                            tailCheckRange.cloneContents().querySelector('img, br, strong, em, mark, code, a');

                        const br = document.createElement('br');
                        range.insertNode(br);

                        if (!hasVisibleTail) {
                            const extraBr = document.createElement('br');
                            br.after(extraBr);
                        }

                        range.setStartAfter(br);
                        range.setEndAfter(br);
                        sel.removeAllRanges();
                        sel.addRange(range);

                        this._saveCurrentRange();
                        this._triggerChange();
                        this._updatePillPosition(block);
                    }
                    return;
                }
            }

            if ((e.key === 'Backspace' || e.key === 'Delete') && !this.isMultiSelectMode) {
             const sel = window.getSelection();
             if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                 const range = sel.getRangeAt(0);
                 const startBlock = range.startContainer.nodeType === 1
                     ? range.startContainer.closest('.unidoc-block')
                     : range.startContainer.parentElement?.closest('.unidoc-block');
                 const endBlock = range.endContainer.nodeType === 1
                     ? range.endContainer.closest('.unidoc-block')
                     : range.endContainer.parentElement?.closest('.unidoc-block');

                 // 判断选区是否直接包裹了整个 canvas 或跨越了多个不同的 Block
            const isWholeCanvasSelected = (range.commonAncestorContainer === this.canvas);
            if (isWholeCanvasSelected || (startBlock && endBlock && startBlock !== endBlock)) {
                    e.preventDefault();
                    const allBlocks = Array.from(this.canvas.querySelectorAll('.unidoc-block'));
                    const touchedBlocks = allBlocks.filter(b => sel.containsNode(b, true));
                    if (touchedBlocks.length > 0) {
                        if (touchedBlocks.length >= allBlocks.length && allBlocks.length > 2) {
                            if (!confirm(`确定要一次性清空全部 ${touchedBlocks.length} 个内容块吗？(清空后可按 Ctrl+Z 撤销)`)) return;
                        }
                        touchedBlocks.forEach(b => b.remove());
                        if (this.canvas.children.length === 0) {
                            const emptyP = this.createBlockElement('p', '');
                            this.canvas.appendChild(emptyP);
                            this._focusBlock(emptyP, true);
                        } else {
                            this._focusBlock(this.canvas.firstElementChild, true);
                        }
                        this.hideBlockControls();
                        this._triggerChange();
                        Toast.show(`🗑️ 已一次性删除 ${touchedBlocks.length} 个 Block！(Ctrl+Z 可撤销)`, 'success');
                    }
                        return;
                    }
                }
            }
            if (e.key === 'Backspace') {
                const text = block.innerText.replace(/\n/g, '').trim();
                if (text === '' && tag !== 'figure' && this.canvas.children.length > 1) {
                    e.preventDefault();
                    this.deleteBlock(block);
                }
            }

            if (e.key === ' ' && tag === 'p') {
                const text = block.innerText.trim();
                if (text === '#') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'h1'); }
                else if (text === '##') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'h2'); }
                else if (text === '###') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'h3'); }
                else if (text === '####') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'h4'); }
                else if (text === '#####') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'h5'); }
                else if (text === '>') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'blockquote'); }
                else if (text === '>>>') { e.preventDefault(); block.innerHTML = ''; this.convertBlockTag(block, 'details'); }
            }
        });
    },

    setContent(content, lang = 'markdown') {
        if (this.isMultiSelectMode) this.toggleMultiSelectMode(false);
        if (!this.canvas) return;
        this.setLanguage(lang);
        this.canvas.innerHTML = '';
        this.hideBlockControls();
        this.lastSavedRange = null;
        this.activeBlock = null;

        if (this.container) this.container.scrollTop = 0;
        this.canvas.scrollTop = 0;

        const raw = this._sanitizePlainText(content || '').trim();

        if (lang !== 'markdown') {
            const codeBlock = this.createBlockElement('pre', content || '');
            this.canvas.appendChild(codeBlock);
            this._resetHistory();
            this.handlePreviewLayout(lang);
            if (this.container) this.container.scrollTop = 0;
            return;
        }

        if (!raw) {
            this.canvas.appendChild(this.createBlockElement('p', ''));
            this._resetHistory();
            this.handlePreviewLayout(lang);
            if (this.container) this.container.scrollTop = 0;
            return;
        }

        let htmlToParse = raw;
        const isAlreadyNativeBlocks = raw.includes('data-block-id=') || /^<(p|h[1-6]|details|figure|blockquote|pre|ul|ol)\b/i.test(raw);
        if (!isAlreadyNativeBlocks && typeof marked !== 'undefined') {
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

            // 🌟 还原已保存的视频媒体块 <figure data-media-type="video">
            if (tag === 'figure' && (node.getAttribute('data-media-type') === 'video' || node.querySelector('video, iframe'))) {
                const videoUrl = node.getAttribute('data-video-url')
                    || node.querySelector('video')?.getAttribute('src')
                    || node.querySelector('iframe')?.getAttribute('src')
                    || '';
                const capEl = node.querySelector('figcaption');
                const vBlock = this.createBlockElement('video-figure', {
                    url: videoUrl,
                    caption: capEl ? capEl.innerHTML : '视频笔记注释...'
                }, existingId, existingUpdated);
                this.canvas.appendChild(vBlock);
                return;
            }

            if (tag === 'figure' || (tag === 'p' && node.querySelector('img') && node.innerText.trim() === '')) {
                const imgEl = node.querySelector('img');
                const capEl = node.querySelector('figcaption');
                if (imgEl) {
                    let src = imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '';
                    let displaySrc = src;
                    if (src.startsWith('images/')) {
                        if (typeof ClipboardManager !== 'undefined' && ClipboardManager.imageCache[src]) {
                            displaySrc = ClipboardManager.imageCache[src];
                        } else {
                            displaySrc = 'notes/' + src;
                        }
                    }
                    const figBlock = this.createBlockElement('figure', {
                        src: displaySrc,
                        dataSrc: src,
                        alt: imgEl.alt || '',
                        caption: capEl ? capEl.innerHTML : (imgEl.alt || '添加图片注释...')
                    }, existingId, existingUpdated);
                    this.canvas.appendChild(figBlock);
                    return;
                }
            }

            if (tag === 'details') {
                const sumEl = node.querySelector('summary');
                const bodyEl = node.querySelector('.details-body');
                let bodyHTML = '';
                if (bodyEl) {
                    bodyHTML = bodyEl.innerHTML;
                } else {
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

        requestAnimationFrame(() => {
            if (this.container) this.container.scrollTop = 0;
            if (typeof LinkEnhancer !== 'undefined') LinkEnhancer.linkifyAllBlocks();
            if (typeof CodeEnhancer !== 'undefined') CodeEnhancer.enhanceAllCodeBlocks();
        });
    },

    getContent() {
        if (!this.canvas) return '';
        if (this.currentLanguage !== 'markdown') {
            return this.canvas.textContent;
        }

        const cloneCanvas = this.canvas.cloneNode(true);
        // 🌟 剥离所有代码增强 UI 头部栏与沙盒预览层，确保保存至 GitHub 的源码 100% 纯净！
        cloneCanvas.querySelectorAll('.code-enhancer-ui').forEach(el => el.remove());
        const blocks = cloneCanvas.querySelectorAll('.unidoc-block');

        blocks.forEach(b => {
            b.classList.remove('active-block', 'dragging-block', 'block-lifted-dragging');
            b.removeAttribute('draggable');
            b.removeAttribute('contenteditable');
            b.querySelectorAll('[contenteditable]').forEach(ce => ce.removeAttribute('contenteditable'));

            b.querySelectorAll('img[data-src]').forEach(img => {
                img.setAttribute('src', img.getAttribute('data-src'));
            });
        });

        return Array.from(cloneCanvas.children).map(el => el.outerHTML).join('\n\n');
    },

    setLanguage(lang) {
        this.currentLanguage = lang;
    },

    setSyntaxTheme(themeName) {
        this.syntaxTheme = themeName || 'default';
        if (!this.canvas) return;
        this.canvas.setAttribute('data-syntax-theme', this.syntaxTheme);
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
            this.hideBlockControls();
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
            this.hideBlockControls();
            this.isRestoringHistory = false;
            if (this.onChangeCallback) this.onChangeCallback(this.getContent());
        } else {
            Toast.show('已是最新状态', 'info');
        }
    },

    insertTextAtCursor(text) {
        if (this.isReadOnly) return;
        const cleanText = this._sanitizePlainText(text);

        const restored = this._restoreSavedRange();
        if (!restored) {
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0 || !this.canvas.contains(sel.anchorNode)) {
                const last = this.activeBlock || this.canvas.lastElementChild;
                if (last) this._focusBlock(last, false);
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
        this.insertTextAtCursor(text);
    },

    findAndReplace(targetStr, replaceStr) {
        if (!this.canvas) return;
        const imgMarkdownMatch = replaceStr.match(/!\[.*?\]\((.*?)\)/);
        if (targetStr.startsWith('![正在上传') && imgMarkdownMatch) {
            const relPath = imgMarkdownMatch[1];
            const displaySrc = (typeof ClipboardManager !== 'undefined' && ClipboardManager.imageCache[relPath])
                ? ClipboardManager.imageCache[relPath]
                : 'notes/' + relPath;

            const blocks = this.canvas.querySelectorAll('.unidoc-block');
            for (const b of blocks) {
                if (b.innerText.includes(targetStr)) {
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

    foldAll() {
        if (!this.canvas) return;
        const detailsList = this.canvas.querySelectorAll('details.unidoc-block');
        detailsList.forEach(d => d.removeAttribute('open'));
        Toast.show(`已折叠全部 ${detailsList.length} 个收纳区块`, 'success');
    },

    unfoldAll() {
        if (!this.canvas) return;
        const detailsList = this.canvas.querySelectorAll('details.unidoc-block');
        detailsList.forEach(d => d.setAttribute('open', ''));
        Toast.show(`已展开全部 ${detailsList.length} 个收纳区块`, 'success');
    },

    formatCodeDocument() {
        if (!this.canvas || this.currentLanguage !== 'json') return;
        try {
            const rawText = this.canvas.textContent;
            const formatted = JSON.stringify(JSON.parse(rawText), null, 4);
            this.setContent(formatted, 'json');
            this._triggerChange();
            Toast.show('JSON 原生排版完成', 'success');
        } catch (e) {
            Toast.show('JSON 格式错误，无法排版', 'error');
        }
    },

    selectAll() {
        if (!this.canvas) return;
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(this.canvas);
        selection.removeAllRanges();
        selection.addRange(range);
        Toast.show('已全选画布内容', 'success');
    },

    toggleMultiSelectMode(forceState = null) {
        if (this.isReadOnly || this.currentLanguage !== 'markdown') return;
        const nextState = (forceState !== null) ? Boolean(forceState) : !this.isMultiSelectMode;
        this.isMultiSelectMode = nextState;

        const batchBar = document.getElementById('unidoc-batch-bar');
        const fabDock = document.getElementById('unidoc-fab-dock');

        if (this.isMultiSelectMode) {
            this.hideBlockControls();
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
         // 临时关闭所有块的可编辑态，防止手机点击勾选时弹出软键盘
            this.canvas.querySelectorAll('[contenteditable="true"]').forEach(el => {
                el.setAttribute('data-was-ce', 'true');
                el.setAttribute('contenteditable', 'false');
            });
            this.canvas.classList.add('multi-select-mode');
            batchBar?.classList.remove('d-none');
            fabDock?.classList.add('d-none');
            this._updateBatchBarCount();
            Toast.show('☑️ 已进入多选模式：点击任意块勾选，底部可一键全选或批量删除', 'info');
        } else {
            this.canvas.classList.remove('multi-select-mode');
            this.canvas.querySelectorAll('.batch-selected').forEach(el => el.classList.remove('batch-selected'));
            this.canvas.querySelectorAll('[data-was-ce="true"]').forEach(el => {
                el.setAttribute('contenteditable', 'true');
                el.removeAttribute('data-was-ce');
            });
            batchBar?.classList.add('d-none');
            fabDock?.classList.remove('d-none');
        }
    },

    _updateBatchBarCount() {
        const count = this.canvas ? this.canvas.querySelectorAll('.unidoc-block.batch-selected').length : 0;
        const total = this.canvas ? this.canvas.querySelectorAll('.unidoc-block').length : 0;
        const countEl = document.getElementById('batch-selected-count');
        const btnAll = document.getElementById('btn-batch-select-all');
        if (countEl) countEl.innerText = `已选 ${count} 块`;
        if (btnAll) {
            btnAll.innerHTML = (count > 0 && count === total)
                ? '<i class="fa-regular fa-square me-1"></i>取消全选'
                : '<i class="fa-solid fa-check-double me-1"></i>全选';
        }
    },

    _bindBatchBarEvents() {
        document.getElementById('btn-batch-select-all')?.addEventListener('click', () => {
            if (!this.canvas || !this.isMultiSelectMode) return;
            const blocks = Array.from(this.canvas.querySelectorAll('.unidoc-block'));
            const selectedCount = blocks.filter(b => b.classList.contains('batch-selected')).length;
            const shouldSelectAll = (selectedCount < blocks.length);
            blocks.forEach(b => b.classList.toggle('batch-selected', shouldSelectAll));
            this._updateBatchBarCount();
        });

        document.getElementById('btn-batch-delete')?.addEventListener('click', () => {
            if (!this.canvas || !this.isMultiSelectMode) return;
            const selected = Array.from(this.canvas.querySelectorAll('.unidoc-block.batch-selected'));
            if (selected.length === 0) return Toast.show('请先点击勾选要删除的 Block 块', 'warning');

            if (!confirm(`确定要批量删除选中的 ${selected.length} 个 Block 块吗？(删除后可按 Ctrl+Z 撤销)`)) return;

            selected.forEach(b => b.remove());
            if (this.canvas.children.length === 0) {
                this.canvas.appendChild(this.createBlockElement('p', ''));
            }
            this.toggleMultiSelectMode(false);
            this._triggerChange();
            Toast.show(`🗑️ 已批量删除 ${selected.length} 个 Block！(Ctrl+Z 可撤销)`, 'success');
            if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('BATCH_DELETE_BLOCKS');
        });

        document.getElementById('btn-batch-exit')?.addEventListener('click', () => {
            this.toggleMultiSelectMode(false);
        });
    },
    setAnchor() {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        this.selectionAnchor = { node: sel.anchorNode, offset: sel.anchorOffset };
        Toast.show('⚑ 已标记物理起点！请点击「选中至此」', 'info');
    },

    selectToHere() {
        if (!this.selectionAnchor) {
            return Toast.show('请先设置起点锚点', 'warning');
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        try {
            const range = document.createRange();
            range.setStart(this.selectionAnchor.node, this.selectionAnchor.offset);
            range.setEnd(sel.focusNode, sel.focusOffset);
            sel.removeAllRanges();
            sel.addRange(range);
            this.selectionAnchor = null;
            Toast.show('🎯 跨块区域已精准选中！', 'success');
        } catch (e) {
            Toast.show('锚点跨度无效，请重新标记', 'warning');
        }
    },

    togglePreview(isPreviewMode) {
        if (!this.canvas) return '';
        const clone = this.canvas.cloneNode(true);
        clone.querySelectorAll('.code-block-header').forEach(el => el.remove());
        clone.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
        clone.querySelectorAll('.unidoc-block').forEach(el => {
            el.classList.remove('active-block', 'dragging-block', 'block-lifted-dragging');
        });
        return clone.innerHTML;
    },

    updatePreview() {
        const previewEl = document.getElementById('markdown-preview');
        if (previewEl && this.canvas) {
            previewEl.innerHTML = this.togglePreview(true);
        }
    },

    handlePreviewLayout(lang) {
        const toggleBtn = document.getElementById('btn-toggle-preview');
        if (toggleBtn) {
            if (lang === 'markdown') toggleBtn.classList.remove('d-none');
            else toggleBtn.classList.add('d-none');
        }
        if (typeof ToolbarManager !== 'undefined') {
            ToolbarManager.updateForLanguage(lang);
        }
    }
};
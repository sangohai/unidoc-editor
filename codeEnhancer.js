// codeEnhancer.js - RoD 轻量独立插件：全语言代码自动识别高亮 + HTML/SVG/JSON/Mermaid 一键沙盒预览 (v2.8.0)
const CodeEnhancer = {
    editorMgr: null,
    mermaidLoaded: false,

    init(editorManagerInstance) {
        this.editorMgr = editorManagerInstance;
        if (!this.editorMgr || !this.editorMgr.canvas) return;

        this._bindObserver();
        this.enhanceAllCodeBlocks();
        console.log('💻 [CodeEnhancer] 全能代码块识别与沙盒预览插件已就绪');
    },

    _detectCodeInfo(codeText) {
        const trimmed = (codeText || '').trim();
        if (!trimmed) return { lang: 'code', previewable: false, label: 'CODE' };

        // 1. 识别 Mermaid 流程图/时序图/思维导图等
        if (/^(graph\s+(TD|TB|BT|RL|LR)|flowchart\s+|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie\b|mindmap|gitGraph|journey)/i.test(trimmed)) {
            return { lang: 'mermaid', previewable: true, label: 'MERMAID' };
        }
        // 2. 识别 SVG / HTML 片段
        if (/^<svg[\s>]/i.test(trimmed) && trimmed.includes('</svg>')) {
            return { lang: 'svg', previewable: true, label: 'SVG' };
        }
        if (/^(<!DOCTYPE\s+html|<html|<div|<section|<article|<table|<form|<style|<button|<canvas)/i.test(trimmed) && /<\/[a-z]+>/i.test(trimmed)) {
            return { lang: 'html', previewable: true, label: 'HTML' };
        }
        // 3. 识别标准 JSON
        if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
            try {
                JSON.parse(trimmed);
                return { lang: 'json', previewable: true, label: 'JSON' };
            } catch (e) {}
        }
        // 4. 其余绝大多数主流语言交由 highlight.js 自动检测
        if (typeof hljs !== 'undefined' && trimmed.length >= 10) {
            try {
                const res = hljs.highlightAuto(trimmed);
                if (res && res.language) {
                    return { lang: res.language, previewable: false, label: res.language.toUpperCase() };
                }
            } catch (e) {}
        }
        return { lang: 'code', previewable: false, label: 'CODE' };
    },

    enhanceCodeBlock(preEl) {
        if (!preEl || preEl.tagName.toLowerCase() !== 'pre') return;
        const codeEl = preEl.querySelector('code');
        if (!codeEl) return;

        const rawCode = codeEl.textContent || '';
        const info = this._detectCodeInfo(rawCode);
        preEl.setAttribute('data-code-lang', info.lang);

        let header = preEl.querySelector(':scope > .code-enhancer-ui.code-block-header');
        if (!header) {
            header = document.createElement('div');
            header.className = 'code-enhancer-ui code-block-header d-flex justify-content-between align-items-center mb-2 pb-1 border-bottom';
            header.setAttribute('contenteditable', 'false');
            preEl.insertBefore(header, codeEl);
        }

        const isPreviewMode = preEl.classList.contains('is-code-previewing');
        const isColorMode = Boolean(preEl.querySelector(':scope > .code-color-view'));

        // 🌟 极简收纳：左侧语言徽标 + 右侧精致 ☰ 汉堡下拉菜单，彻底告别移动端按钮拥挤！
        header.innerHTML = `
            <span class="badge bg-secondary-subtle text-body-emphasis font-monospace d-inline-flex align-items-center" style="font-size:10.5px;">
                <i class="fa-solid fa-terminal me-1 text-success"></i>${info.label}
                ${isPreviewMode ? '<span class="ms-1 text-primary">(预览中)</span>' : (isColorMode ? '<span class="ms-1 text-warning">(着色)</span>' : '')}
            </span>
            <div class="dropdown">
                <button type="button" class="btn btn-sm btn-outline-secondary border-0 py-0 px-2 rounded-pill" data-bs-toggle="dropdown" title="代码操作菜单" style="font-size:13px;">
                    <i class="fa-solid fa-bars"></i>
                </button>
                <ul class="dropdown-menu dropdown-menu-end shadow-sm p-1" style="min-width: 145px; font-size: 12.5px; z-index: 1065;">
                    ${info.previewable ? `
                        <li>
                            <a class="dropdown-item rounded py-1 btn-code-preview" href="#">
                                <i class="fa-solid ${isPreviewMode ? 'fa-code text-primary' : 'fa-play text-primary'} me-2" style="width:16px;"></i>${isPreviewMode ? '切回源码' : '预览效果'}
                            </a>
                        </li>
                    ` : ''}
                    ${!isPreviewMode && typeof hljs !== 'undefined' ? `
                        <li>
                            <a class="dropdown-item rounded py-1 btn-code-highlight" href="#">
                                <i class="fa-solid fa-palette text-warning me-2" style="width:16px;"></i>${isColorMode ? '切回编辑' : '语法着色'}
                            </a>
                        </li>
                    ` : ''}
                    <li>
                        <a class="dropdown-item rounded py-1 btn-code-copy" href="#">
                            <i class="fa-regular fa-copy text-info me-2" style="width:16px;"></i>复制代码
                        </a>
                    </li>
                </ul>
            </div>
        `;

        header.querySelector('.btn-code-copy')?.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
                await navigator.clipboard.writeText(codeEl.textContent || '');
                Toast.show(`📋 已复制 ${info.label} 代码`, 'success');
                if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('CODE_COPY_' + info.label);
            } catch (err) {
                Toast.show('复制失败', 'warning');
            }
        });

        header.querySelector('.btn-code-highlight')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._toggleSyntaxColor(preEl, codeEl, info.lang);
        });

        header.querySelector('.btn-code-preview')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._toggleSandboxPreview(preEl, codeEl, info);
        });
    },

    _toggleSyntaxColor(preEl, codeEl, lang) {
        let colorLayer = preEl.querySelector(':scope > .code-color-view');
        if (colorLayer) {
            colorLayer.remove();
            codeEl.classList.remove('d-none');
            this.enhanceCodeBlock(preEl);
            return;
        }
        if (typeof hljs === 'undefined') return Toast.show('语法高亮组件加载中...', 'info');

        const raw = codeEl.textContent || '';
        let html = '';
        try {
            html = (lang && lang !== 'code' && lang !== 'mermaid' && hljs.getLanguage(lang))
                ? hljs.highlight(raw, { language: lang }).value
                : hljs.highlightAuto(raw).value;
        } catch (e) {
            html = raw.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        }

        colorLayer = document.createElement('div');
        colorLayer.className = 'code-enhancer-ui code-color-view hljs rounded p-2';
        colorLayer.setAttribute('contenteditable', 'false');
        colorLayer.title = '双击切回源码编辑';
        colorLayer.innerHTML = html;
        colorLayer.addEventListener('dblclick', () => {
            colorLayer.remove();
            codeEl.classList.remove('d-none');
            this.enhanceCodeBlock(preEl);
            codeEl.focus();
        });

        codeEl.classList.add('d-none');
        preEl.appendChild(colorLayer);
        this.enhanceCodeBlock(preEl);
    },

    async _toggleSandboxPreview(preEl, codeEl, info) {
        const existing = preEl.querySelector(':scope > .code-sandbox-preview');
        if (existing) {
            existing.remove();
            preEl.querySelector(':scope > .code-color-view')?.remove();
            codeEl.classList.remove('d-none');
            preEl.classList.remove('is-code-previewing');
            this.enhanceCodeBlock(preEl);
            return;
        }

        const rawCode = (codeEl.textContent || '').trim();
        const wrap = document.createElement('div');
        wrap.className = 'code-enhancer-ui code-sandbox-preview rounded p-2 bg-body border';
        wrap.setAttribute('contenteditable', 'false');

        if (info.lang === 'json') {
            try {
                const pretty = JSON.stringify(JSON.parse(rawCode), null, 2);
                const pre = document.createElement('pre');
                pre.className = 'mb-0 p-2 rounded hljs';
                pre.style.whiteSpace = 'pre-wrap';
                pre.innerHTML = typeof hljs !== 'undefined' ? hljs.highlight(pretty, { language: 'json' }).value : pretty;
                wrap.appendChild(pre);
            } catch (e) {
                wrap.innerHTML = `<div class="text-danger small">JSON 格式有误: ${e.message}</div>`;
            }
        } else if (info.lang === 'svg') {
            wrap.style.textAlign = 'center';
            wrap.innerHTML = rawCode;
        } else if (info.lang === 'html') {
            const iframe = document.createElement('iframe');
            iframe.setAttribute('sandbox', 'allow-scripts');
            iframe.style.cssText = 'width:100%;min-height:220px;border:0;background:#fff;border-radius:6px;';
            iframe.srcdoc = rawCode;
            wrap.appendChild(iframe);
        } else if (info.lang === 'mermaid') {
            wrap.innerHTML = '<div class="text-muted small py-3 text-center"><i class="fa-solid fa-spinner fa-spin me-2"></i>正在渲染 Mermaid 图表...</div>';
            this._renderMermaid(wrap, rawCode);
        }

        preEl.querySelector(':scope > .code-color-view')?.remove();
        codeEl.classList.add('d-none');
        preEl.classList.add('is-code-previewing');
        preEl.appendChild(wrap);
        this.enhanceCodeBlock(preEl);
        if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('CODE_PREVIEW_' + info.label);
    },

    async _renderMermaid(containerEl, code) {
        try {
            if (!window.mermaid) {
                await new Promise((resolve, reject) => {
                    const s = document.createElement('script');
                    s.src = 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js';
                    s.onload = resolve;
                    s.onerror = () => reject(new Error('Mermaid 引擎加载失败'));
                    document.head.appendChild(s);
                });
                window.mermaid.initialize({ startOnLoad: false, theme: document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'dark' : 'default' });
            }
            const id = 'mmd-' + Date.now();
            const { svg } = await window.mermaid.render(id, code);
            containerEl.style.overflowX = 'auto';
            containerEl.innerHTML = svg;
        } catch (err) {
            containerEl.innerHTML = `<div class="text-danger small p-2">Mermaid 渲染失败: ${err.message}</div>`;
        }
    },

    enhanceAllCodeBlocks() {
        if (!this.editorMgr?.canvas) return;
        this.editorMgr.canvas.querySelectorAll('pre.unidoc-block').forEach(pre => this.enhanceCodeBlock(pre));
    },

    _bindObserver() {
        // 代码块失焦时自动重新检测语言徽标
        this.editorMgr.canvas.addEventListener('focusout', (e) => {
            const pre = e.target.closest('pre.unidoc-block');
            if (pre) setTimeout(() => this.enhanceCodeBlock(pre), 60);
        });
    }
};
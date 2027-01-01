// workbench/wbCore.js - B容器数据底座 (状态管理 / 块编排 / 语义槽位 / 纯文本清洗 / Token估算) | @version v4.1.0-dev.2
const WbCore = {
    STORAGE_KEY: 'unidoc_workbench_blocks_v1',
    blocks: [],
    activeId: null,
    mode: 'style', // 'style' (🎨 文本修饰与展示) | 'llm' (🤖 LLM Prompt 预处理)

    ROLE_META: {
        content:     { label: '正文/素材', color: '#656d76' },
        context:     { label: '背景 Context', color: '#0d6efd' },
        instruction: { label: '指令 Task', color: '#198754' },
        constraint:  { label: '约束 Rules', color: '#dc3545' },
        example:     { label: '示例 Example', color: '#9333ea' }
    },

    init() {
        this.load();
    },

    load() {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            this.blocks = Array.isArray(parsed)
                ? parsed.map(b => ({
                    id: b.id || this.genId(),
                    tag: b.tag || 'p',
                    role: b.role || 'content',
                    html: b.html || '',
                    source: b.source || '手工录入',
                    checked: Boolean(b.checked)
                }))
                : [];
            this.activeId = this.blocks[0]?.id || null;
        } catch (err) {
            this.blocks = [];
            this.activeId = null;
        }
    },

    save() {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.blocks));
        } catch (err) {
            console.warn('WbCore 缓存写入失败:', err);
        }
    },

    genId() {
        return 'wb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    },

    getActiveIndex() {
        return this.blocks.findIndex(b => b.id === this.activeId);
    },

    getActiveBlock() {
        return this.blocks.find(b => b.id === this.activeId) || null;
    },

    setActive(id) {
        this.activeId = id;
    },

    addBlock({ tag = 'p', role = 'content', html = '', source = '手工录入', insertAfterActive = false } = {}) {
        const block = { id: this.genId(), tag, role, html, source, checked: false };
        const idx = insertAfterActive ? this.getActiveIndex() : -1;
        if (idx >= 0) this.blocks.splice(idx + 1, 0, block);
        else this.blocks.push(block);
        this.activeId = block.id;
        this.save();
        return block;
    },

    updateHtml(id, html) {
        const b = this.blocks.find(item => item.id === id);
        if (b) {
            b.html = html;
            this.save();
        }
    },

    setTag(tag) {
        const b = this.getActiveBlock();
        if (!b) return false;
        b.tag = tag;
        this.save();
        return true;
    },

    setRole(id, role) {
        const b = this.blocks.find(item => item.id === id);
        if (!b) return false;
        b.role = role;
        this.save();
        return true;
    },

    moveActive(delta) {
        const idx = this.getActiveIndex();
        if (idx < 0) return null;
        const target = idx + delta;
        if (target < 0 || target >= this.blocks.length) return null;
        const [item] = this.blocks.splice(idx, 1);
        this.blocks.splice(target, 0, item);
        this.save();
        return item;
    },

    deleteActive() {
        const idx = this.getActiveIndex();
        if (idx < 0) return false;
        this.blocks.splice(idx, 1);
        this.activeId = this.blocks[Math.max(0, idx - 1)]?.id || null;
        this.save();
        return true;
    },

    deleteChecked() {
        const count = this.blocks.filter(b => b.checked).length;
        if (count === 0) return 0;
        this.blocks = this.blocks.filter(b => !b.checked);
        if (!this.blocks.some(b => b.id === this.activeId)) {
            this.activeId = this.blocks[0]?.id || null;
        }
        this.save();
        return count;
    },

    clearAll() {
        this.blocks = [];
        this.activeId = null;
        this.save();
    },

    mergeActive(direction = 'up') {
        const idx = this.getActiveIndex();
        if (idx < 0) return { ok: false, msg: '请先点击选中一个块' };

        if (direction === 'up') {
            if (idx === 0) return { ok: false, msg: '上方没有可合并的块' };
            const prev = this.blocks[idx - 1];
            const curr = this.blocks[idx];
            prev.html = prev.html && curr.html ? `${prev.html}<br>${curr.html}` : (prev.html || curr.html);
            this.blocks.splice(idx, 1);
            this.activeId = prev.id;
            this.save();
            return { ok: true, focusId: prev.id, msg: '⬆️ 已向上合并至上一块' };
        } else {
            if (idx >= this.blocks.length - 1) return { ok: false, msg: '下方没有可合并的块' };
            const curr = this.blocks[idx];
            const next = this.blocks[idx + 1];
            curr.html = curr.html && next.html ? `${curr.html}<br>${next.html}` : (curr.html || next.html);
            this.blocks.splice(idx + 1, 1);
            this.save();
            return { ok: true, focusId: curr.id, msg: '⬇️ 已向下吸入下一块' };
        }
    },

    // ================= 纯文本清洗器与序列化（为 LLM Prompt 模式服务） =================
    escapeHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    sanitizeInlineHtml(html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html || '';
        tmp.querySelectorAll('script, style, iframe, button, input').forEach(el => el.remove());
        return tmp.innerHTML.trim();
    },

    // 彻底剥离所有视觉修饰 (<mark>/加粗/颜色/隐形符)，输出 100% 纯净文本
    htmlToPureText(html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html || '';
        tmp.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        tmp.querySelectorAll('p, div, li').forEach(el => {
            el.insertAdjacentText('afterend', '\n');
        });
        return (tmp.textContent || '')
            .replace(/[\u200B-\u200D\uFEFF\u202A-\u202E]/g, '')
            .replace(/\u00A0/g, ' ')
            .replace(/\r\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    },

    // 一键清洗所有块的视觉修饰为纯文本
    stripAllDecorations() {
        this.blocks.forEach(b => {
            const pure = this.htmlToPureText(b.html);
            b.html = this.escapeHtml(pure).replace(/\n/g, '<br>');
        });
        this.save();
    },

    // 导出正式语义 HTML（供「另存为」写入 A 区并同步 GitHub）
    exportFormalHtml() {
        const htmlParts = this.blocks.map(b => {
            const tag = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'pre'].includes(b.tag) ? b.tag : 'p';
            if (tag === 'pre') {
                return `<pre><code>${this.escapeHtml(this.htmlToPureText(b.html))}</code></pre>`;
            }
            return `<${tag}>${b.html || ''}</${tag}>`;
        });

        const firstText = this.blocks[0] ? this.htmlToPureText(this.blocks[0].html) : '';
        const suggestedTitle = firstText.split('\n')[0].trim().substring(0, 18) || `重组笔记_${new Date().toISOString().slice(5, 10)}`;
        return { html: htmlParts.join('\n\n'), suggestedTitle };
    },

    // 轻量本地 Token 估算器（中英混合高精度近似）
    estimateTokens(text) {
        const str = String(text || '');
        if (!str) return 0;
        const cjkCount = (str.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g) || []).length;
        const otherCount = str.length - cjkCount;
        return Math.ceil(cjkCount * 1.5 + otherCount * 0.28);
    }
};
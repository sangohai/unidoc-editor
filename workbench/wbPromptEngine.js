// workbench/wbPromptEngine.js - 🤖 LLM Prompt 预处理与多模型编译器 (Gemini/Claude/ChatGPT) | @version v4.1.0-dev.2
const WbPromptEngine = {
    TEMPLATES: {
        free: {
            name: '自由组装 (按各块角色槽位)',
            defaultInstruction: '',
            defaultConstraints: ''
        },
        refine: {
            name: '✨ 文章精炼与逻辑重组',
            defaultInstruction: '请将上述多段碎片素材整理、去重并重组为一篇结构清晰、逻辑连贯的完整文章。',
            defaultConstraints: '1. 100% 保留原始核心事实与观点，不凭空捏造；\n2. 去除口语化废话与重复表达；\n3. 使用清晰的小标题分层呈现。'
        },
        summarize: {
            name: '📌 跨文档核心要点提炼',
            defaultInstruction: '请综合分析以上全部素材，提炼出核心结论、关键论据以及可执行的行动清单。',
            defaultConstraints: '1. 输出分为「一句话核心结论」「关键要点（分条）」「下一步建议」三部分；\n2. 语言简洁精准，直击重点。'
        },
        translate: {
            name: '🌐 专业双语精准翻译',
            defaultInstruction: '请将以上素材精准翻译为目标语言（中文译英文，或英文译中文），确保表达地道自然。',
            defaultConstraints: '1. 忠实原意，专有名词与技术术语保持前后一致；\n2. 保留原有的段落逻辑结构。'
        },
        review: {
            name: '🔍 深度批判性分析与优化',
            defaultInstruction: '请作为资深领域专家审阅以上内容，指出其中的逻辑漏洞、潜在风险与可优化方向，并给出具体改写建议。',
            defaultConstraints: '1. 直接切入实质问题，不客套；\n2. 每条建议需附带具体的改进示例。'
        }
    },

    // 将 B 容器块数组清洗并分组（绝不污染原块的修饰样式）
    _groupCleanBlocks(blocks) {
        const groups = { context: [], content: [], instruction: [], constraint: [], example: [] };
        (blocks || []).forEach((b, idx) => {
            const text = WbCore.htmlToPureText(b.html);
            if (!text) return;
            const role = groups[b.role] ? b.role : 'content';
            const prefix = b.tag && b.tag.startsWith('h') ? `${'#'.repeat(parseInt(b.tag[1], 10) || 2)} ` : '';
            const formatted = b.tag === 'pre' ? `\`\`\`\n${text}\n\`\`\`` : `${prefix}${text}`;
            groups[role].push({
                index: idx + 1,
                source: b.source || '',
                text: formatted
            });
        });
        return groups;
    },

    // 核心编译函数：按目标 LLM 输出其最擅长解析的高纯度 Prompt
    compile(blocks, { targetLlm = 'gemini', templateId = 'free', extraInstruction = '' } = {}) {
        const tpl = this.TEMPLATES[templateId] || this.TEMPLATES.free;
        const g = this._groupCleanBlocks(blocks);

        const contextText = g.context.map(i => i.text).join('\n\n');
        const contentText = g.content.map(i => i.text).join('\n\n');
        const exampleText = g.example.map(i => i.text).join('\n\n');

        const instructionParts = [
            ...g.instruction.map(i => i.text),
            tpl.defaultInstruction,
            (extraInstruction || '').trim()
        ].filter(Boolean);
        const instructionText = instructionParts.join('\n\n');

        const constraintParts = [
            ...g.constraint.map(i => i.text),
            tpl.defaultConstraints
        ].filter(Boolean);
        const constraintText = constraintParts.join('\n');

        if (!contextText && !contentText && !instructionText && !constraintText && !exampleText) {
            return '';
        }

        // 1. Claude 专属：语义 XML 标签结构（Anthropic 官方最佳实践）
        if (targetLlm === 'claude') {
            const sections = [];
            if (contextText) sections.push(`<context>\n${contextText}\n</context>`);
            if (contentText) sections.push(`<source_materials>\n${contentText}\n</source_materials>`);
            if (exampleText) sections.push(`<examples>\n${exampleText}\n</examples>`);
            if (instructionText) sections.push(`<instructions>\n${instructionText}\n</instructions>`);
            if (constraintText) sections.push(`<constraints>\n${constraintText}\n</constraints>`);
            return sections.join('\n\n');
        }

        // 2. ChatGPT 专属：结构化角色分段式
        if (targetLlm === 'chatgpt') {
            const sections = [];
            if (contextText) sections.push(`### Context\n${contextText}`);
            if (contentText) sections.push(`### Input Materials\n${contentText}`);
            if (exampleText) sections.push(`### Reference Examples\n${exampleText}`);
            if (instructionText) sections.push(`### Task\n${instructionText}`);
            if (constraintText) sections.push(`### Constraints\n${constraintText}`);
            return sections.join('\n\n---\n\n');
        }

        // 3. Gemini 专属（默认）：清晰 Markdown 标题层级（Google Gemini 官方推荐格式）
        const sections = [];
        if (contextText) sections.push(`## 背景信息 (Context)\n${contextText}`);
        if (contentText) sections.push(`## 核心素材 (Materials)\n${contentText}`);
        if (exampleText) sections.push(`## 参考示例 (Examples)\n${exampleText}`);
        if (instructionText) sections.push(`## 任务指令 (Task)\n${instructionText}`);
        if (constraintText) sections.push(`## 输出约束 (Constraints)\n${constraintText}`);
        return sections.join('\n\n');
    },

    async copyCompiledPrompt(text) {
        if (!text || !text.trim()) {
            return Toast.show('当前没有可复制的 Prompt 内容', 'warning');
        }
        try {
            await navigator.clipboard.writeText(text);
            const tokens = WbCore.estimateTokens(text);
            Toast.show(`🤖 精准 Prompt 已复制！(约 ${tokens} Tokens)`, 'success');
        } catch (err) {
            Toast.show('复制失败，请手动全选下方文本框复制', 'warning');
        }
    }
};
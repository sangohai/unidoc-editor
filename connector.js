// connector.js - 核心中间件与事件指令总线 (v3.0 Pure Core)
const Connector = {
    engine: null,
    actionLog: [],

    init(editorEngineInstance) {
        this.engine = editorEngineInstance;
        this.log('SYSTEM', 'Connector (中间件) 初始化成功 [v3.0 Pure Core]。');
    },

    log(action, payload = '') {
        const time = new Date().toLocaleTimeString();
        const logEntry = `[${time}] COMMAND: ${action} ${payload ? '| VALUE: ' + payload : ''}`;
        this.actionLog.push(logEntry);
        if (this.actionLog.length > 200) this.actionLog.shift();
        console.log(`%c${logEntry}`, 'color: #0d6efd; font-weight: bold;');
    },

    execute(action, payload = null) {
        this.log(action, payload);

        // 容器抽屉指令不强依赖主编辑器状态，可独立触发
        if (action === 'TOGGLE_WORKBENCH') {
            if (typeof WorkbenchDrawer !== 'undefined') WorkbenchDrawer.toggle();
            return;
        }
        if (action === 'SEND_TO_WORKBENCH') {
            if (typeof WorkbenchDrawer !== 'undefined') WorkbenchDrawer.captureFromEditor(payload);
            return;
        }

        if (!this.engine) {
            return Toast.show('系统错误：底层引擎未就绪', 'error');
        }

        try {
            switch (action) {
                // --- 基础行内与原生标签指令 ---
                case 'FORMAT_BOLD':
                case 'FORMAT_ITALIC':
                case 'FORMAT_MARK':
                case 'FORMAT_LINK':
                case 'FORMAT_IMAGE':
                case 'FORMAT_CODE':
                    this.engine.applyMarkdownFormat(action.split('_')[1].toLowerCase());
                    break;
                case 'INSERT_TEXT':
                    this.engine.insertTextAtCursor(payload);
                    break;
                case 'SANITIZE_FORMAT':
                    this.engine.sanitizeFormat();
                    break;
                case 'INSERT_CODE_BLOCK':
                    if (this.engine.insertCodeWindowBlock) this.engine.insertCodeWindowBlock(payload || '');
                    break;

                // --- 选取与阅读视图 ---
                case 'SELECT_ALL':
                    this.engine.selectAll();
                    break;
                case 'TOGGLE_PREVIEW':
                    return this.engine.togglePreview(payload);

                // --- 全局排版偏好 (CSS 变量，不污染源码) ---
                case 'CHANGE_LANGUAGE':
                    this.engine.setLanguage(payload);
                    break;
                case 'CHANGE_FONT_SIZE':
                    document.documentElement.style.setProperty('--editor-font-size', payload + 'px');
                    break;
                case 'CHANGE_FONT_FAMILY':
                    document.documentElement.style.setProperty('--editor-font-family', payload);
                    break;
                case 'CHANGE_LINE_HEIGHT':
                    document.documentElement.style.setProperty('--editor-line-height', payload);
                    break;
                case 'CHANGE_SYNTAX_THEME':
                    if (this.engine.setSyntaxTheme) this.engine.setSyntaxTheme(payload);
                    break;

                // --- 保留的独立实用工具 ---
                case 'COMMAND_PALETTE':
                    if (window.openCommandPalette) window.openCommandPalette();
                    break;
                case 'VIEW_CLIPBOARD':
                    if (typeof ClipboardManager !== 'undefined') ClipboardManager.viewClipboard();
                    break;
                case 'GARBAGE_COLLECT':
                    if (typeof GarbageCollector !== 'undefined') GarbageCollector.scan();
                    break;
                case 'CUSTOMIZE_TOOLBAR':
                    if (typeof ToolbarManager !== 'undefined') ToolbarManager.openCustomizeModal();
                    break;
                case 'UNDO':
                    if (this.engine.undo) this.engine.undo();
                    break;
                case 'REDO':
                    if (this.engine.redo) this.engine.redo();
                    break;

                default:
                    console.warn(`未知的指令: ${action}`);
            }
        } catch (error) {
            console.error(`指令 [${action}] 执行失败:`, error);
            Toast.show(`操作失败: ${error.message}`, 'error');
        }
    }
};
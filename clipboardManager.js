// clipboardManager.js - 100% 完整纯文本安全粘贴 + Canvas <=2MB 图片压缩引擎 | @version v3.0.0-dev.2
const ClipboardManager = {
    editorMgr: null,
    imageCache: {},
    fileInput: null,

    isProUser: false,
    MAX_IMAGE_SIZE: 2 * 1024 * 1024, // 2MB 硬上限
    STANDARD_MAX_DIMENSION: 1600,
    STANDARD_QUALITY: 0.80,

    init(EditorManagerInstance) {
        this.editorMgr = EditorManagerInstance;
        this._createHiddenFileInput();
        this.bindEvents();
    },

    _createHiddenFileInput() {
        if (this.fileInput) return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.style.display = 'none';

        input.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) {
                this.uploadImageToGitHub(file);
            }
            input.value = '';
        });

        document.body.appendChild(input);
        this.fileInput = input;
    },

    openLocalImagePicker() {
        if (!this.editorMgr || this.editorMgr.isReadOnly) return;
        if (!this.fileInput) this._createHiddenFileInput();
        this.fileInput.click();
    },

    bindEvents() {
        document.addEventListener('paste', (e) => this.handlePaste(e), true);

        document.getElementById('btn-modal-shred')?.addEventListener('click', () => {
            this.shredClipboard();
            bootstrap.Modal.getInstance(document.getElementById('clipboardModal'))?.hide();
        });
    },

    // 🌟 v3.0 纯净无损粘贴管线：图片走压缩上传；文字 100% 走纯文本安全通道，绝不丢字、绝不截断、绝不误判！
    handlePaste(e) {
        if (!this.editorMgr || typeof this.editorMgr.hasFocus !== 'function' || !this.editorMgr.hasFocus()) return;

        const clipboardData = e.clipboardData || window.clipboardData;
        if (!clipboardData) return;

        // 1. 优先拦截剪贴板图片（仅 markdown 文档模式）
        const items = clipboardData.items;
        if (this.editorMgr.currentLanguage === 'markdown' && items) {
            for (let i = 0; i < items.length; i++) {
                if (items[i].type.indexOf('image/') === 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    const file = items[i].getAsFile();
                    if (file) this.uploadImageToGitHub(file);
                    return;
                }
            }
        }

        // 2. 文字粘贴：统一走 100% 完整纯文本安全插入（仅剥离隐形零宽追踪字符）
        const plainText = clipboardData.getData('text/plain');
        if (typeof plainText === 'string' && plainText.length > 0) {
            e.preventDefault();
            e.stopPropagation();

            const trackerRegex = /[\u200B-\u200D\uFEFF\u202A-\u202E]/g;
            const hadTracker = trackerRegex.test(plainText);
            const cleanText = plainText.replace(trackerRegex, '').replace(/\r\n/g, '\n');

            if (typeof this.editorMgr.insertPlainTextSafe === 'function') {
                this.editorMgr.insertPlainTextSafe(cleanText);
            } else {
                this.editorMgr.replaceSelection(cleanText);
            }

            if (hadTracker) {
                Toast.show('🛡️ 已完整粘贴并清洗隐形追踪字符', 'info');
            }
        }
    },

    // ==========================================
    // 原生 HTML5 Canvas 阶梯式强制图片压缩引擎 (<= 2MB)
    // ==========================================
    _compressImageFile(file) {
        return new Promise((resolve, reject) => {
            const isGifUnderLimit = (file.type === 'image/gif' && file.size <= this.MAX_IMAGE_SIZE);

            const reader = new FileReader();
            reader.onerror = () => reject(new Error('读取本地图片失败'));
            reader.onload = (event) => {
                const rawBase64 = event.target.result;

                if ((this.isProUser && file.size <= this.MAX_IMAGE_SIZE) || isGifUnderLimit) {
                    return resolve({
                        base64String: rawBase64,
                        ext: file.type === 'image/gif' ? 'gif' : 'png',
                        originalSize: file.size,
                        compressedSize: file.size,
                        wasCompressed: false
                    });
                }

                const img = new Image();
                img.onerror = () => reject(new Error('图片格式解析失败'));
                img.onload = () => {
                    let targetW = img.naturalWidth || img.width;
                    let targetH = img.naturalHeight || img.height;
                    const maxDim = this.STANDARD_MAX_DIMENSION;

                    if (targetW > maxDim || targetH > maxDim) {
                        if (targetW >= targetH) {
                            targetH = Math.round((targetH * maxDim) / targetW);
                            targetW = maxDim;
                        } else {
                            targetW = Math.round((targetW * maxDim) / targetH);
                            targetH = maxDim;
                        }
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = targetW;
                    canvas.height = targetH;
                    const ctx = canvas.getContext('2d');

                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, targetW, targetH);
                    ctx.drawImage(img, 0, 0, targetW, targetH);

                    let quality = this.STANDARD_QUALITY;
                    let compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
                    let approxBytes = Math.round((compressedDataUrl.length * 3) / 4);

                    while (approxBytes > this.MAX_IMAGE_SIZE && quality > 0.3) {
                        quality -= 0.15;
                        compressedDataUrl = canvas.toDataURL('image/jpeg', Math.max(0.25, quality));
                        approxBytes = Math.round((compressedDataUrl.length * 3) / 4);
                    }

                    if (file.size < approxBytes && file.size <= this.MAX_IMAGE_SIZE) {
                        const rawExt = (file.type && file.type.split('/')[1]) ? file.type.split('/')[1].replace('jpeg', 'jpg') : 'png';
                        return resolve({
                            base64String: rawBase64,
                            ext: rawExt,
                            originalSize: file.size,
                            compressedSize: file.size,
                            wasCompressed: false
                        });
                    }

                    resolve({
                        base64String: compressedDataUrl,
                        ext: 'jpg',
                        originalSize: file.size,
                        compressedSize: approxBytes,
                        wasCompressed: true
                    });
                };
                img.src = rawBase64;
            };
            reader.readAsDataURL(file);
        });
    },

    _formatSize(bytes) {
        if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + 'MB';
        return Math.max(1, Math.round(bytes / 1024)) + 'KB';
    },

    async uploadImageToGitHub(file) {
        if (!this.editorMgr || !this.editorMgr.canvas) return;

        Toast.show('⚡ 正在智能压缩优化图片并准备上传...', 'info');

        let processed;
        try {
            processed = await this._compressImageFile(file);
        } catch (compErr) {
            return Toast.show(`图片处理失败: ${compErr.message}`, 'error');
        }

        if (processed.compressedSize > this.MAX_IMAGE_SIZE) {
            return Toast.show(`⚠️ 图片压缩后仍超过 2MB 上限，请裁剪后再试`, 'error');
        }

        const timestamp = Date.now();
        const fileName = `img_${timestamp}.${processed.ext}`;
        const relativePath = `images/${fileName}`;
        const placeholder = `![正在上传 ${fileName}...]()`;

        const newBlock = this.editorMgr.createBlockElement('p', placeholder);
        if (this.editorMgr.activeBlock && this.editorMgr.canvas.contains(this.editorMgr.activeBlock)) {
            this.editorMgr.activeBlock.after(newBlock);
        } else {
            this.editorMgr.canvas.appendChild(newBlock);
        }

        const base64String = processed.base64String;
        const pureBase64 = base64String.split(',')[1];
        this.imageCache[relativePath] = base64String;

        try {
            await GitHubAPI.uploadImage(`notes/${relativePath}`, pureBase64);
            this.editorMgr.findAndReplace(placeholder, `![图片](${relativePath})`);

            if (processed.wasCompressed) {
                const origStr = this._formatSize(processed.originalSize);
                const compStr = this._formatSize(processed.compressedSize);
                Toast.show(`✅ 已智能压缩上传 (${origStr} ➔ ${compStr} 标准画质)`, 'success');
            } else {
                Toast.show(`✅ 图片已上传 (${this._formatSize(processed.compressedSize)})`, 'success');
            }

            if (typeof this.editorMgr.updatePreview === 'function') {
                this.editorMgr.updatePreview();
            }
        } catch (error) {
            newBlock.remove();
            Toast.show(`图片上传失败: ${error.message}`, 'error');
        }
    },

    async viewClipboard() {
        try {
            const text = await navigator.clipboard.readText();
            document.getElementById('clipboard-content-view').value = text || '(剪贴板为空或只包含图片)';
            new bootstrap.Modal(document.getElementById('clipboardModal')).show();
        } catch (err) {
            Toast.show('无法读取剪贴板，请检查浏览器权限设置', 'warning');
        }
    },

    async shredClipboard() {
        try {
            await navigator.clipboard.writeText(' ');
            Toast.show('🧹 剪贴板内存已彻底粉碎！', 'success');
        } catch (err) {
            Toast.show('粉碎失败', 'error');
        }
    }
};
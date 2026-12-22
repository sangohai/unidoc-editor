// pixelSnow.js - 圣诞季限定 RoD 微插件：首页稀疏像素雪花飘落 + 点击爆裂方格像素碎屑 (v2.8.6)
// 极低能耗：严格限流 (<=14片)，点击第一个 Block 进入编辑态时自动联动关闭雪花与 UniBot 小游戏
const PixelSnow = {
    layerEl: null,
    spawnTimer: null,
    isActive: false,
    maxFlakes: 14,

    init() {
        this._mountLayer();
        this._bindExitOnEdit();
        this.checkState();
    },

    _mountLayer() {
        const host = document.getElementById('editor-container')?.parentElement;
        if (!host || document.getElementById('unidoc-pixel-snow-layer')) return;

        const layer = document.createElement('div');
        layer.id = 'unidoc-pixel-snow-layer';
        layer.className = 'unidoc-pixel-snow-layer d-none';
        host.appendChild(layer);
        this.layerEl = layer;
    },

    // 🌟 监听：一旦点击第一个 Block 准备输入文字，立刻自动关闭像素雪花 + UniBot 小游戏，秒进编辑状态！
    _bindExitOnEdit() {
        const canvas = document.getElementById('unidoc-canvas');
        if (!canvas) return;

        const enterEditAndStopFun = () => {
            if (this.isActive) this.stopAndHide();
            if (typeof PixelRunner !== 'undefined' && typeof PixelRunner.hideAndSleep === 'function') {
                PixelRunner.hideAndSleep();
            }
        };

        canvas.addEventListener('focusin', enterEditAndStopFun);
        canvas.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.unidoc-block')) {
                enterEditAndStopFun();
            }
        });
    },

    checkState() {
        const hasOpenFile = (typeof AppState !== 'undefined' && Boolean(AppState.currentFilePath));
        const hasDraftText = (typeof EditorManager !== 'undefined' && EditorManager.canvas && EditorManager.canvas.textContent.trim().length > 0);
        const inEditFocus = (typeof EditorManager !== 'undefined' && typeof EditorManager.hasFocus === 'function' && EditorManager.hasFocus());

        if (hasOpenFile || hasDraftText || inEditFocus) {
            this.stopAndHide();
        } else {
            this.start();
        }
    },

    start() {
        if (!this.layerEl || this.isActive) return;
        this.isActive = true;
        this.layerEl.classList.remove('d-none');

        // 初始先轻盈飘下 4 片，随后每 1.15 秒稀疏生成 1 片
        for (let i = 0; i < 4; i++) {
            setTimeout(() => { if (this.isActive) this._spawnFlake(); }, i * 350);
        }
        this.spawnTimer = setInterval(() => {
            if (this.isActive && document.visibilityState === 'visible') {
                this._spawnFlake();
            }
        }, 1150);
    },

    stopAndHide() {
        this.isActive = false;
        if (this.spawnTimer) {
            clearInterval(this.spawnTimer);
            this.spawnTimer = null;
        }
        if (this.layerEl) {
            this.layerEl.innerHTML = '';
            this.layerEl.classList.add('d-none');
        }
    },

    _spawnFlake() {
        if (!this.layerEl) return;
        if (this.layerEl.querySelectorAll('.pixel-snowflake').length >= this.maxFlakes) return;

        // 🌟 随机掉落池：雪花占大头 (60%)，随机穿插惊喜图案 🎄圣诞树 / 🎁礼物 / 🧀奶酪！
        const roll = Math.random();
        let symbol = '❄';
        let burstPalette = ['#74c0fc', '#a5d8ff', '#ffffff', '#e7f5ff']; // 冰雪蓝白碎屑

        if (roll < 0.14) {
            symbol = '🎄';
            burstPalette = ['#2b8a3e', '#51cf66', '#ff6b6b', '#ffd43b']; // 圣诞红绿金碎屑
        } else if (roll < 0.28) {
            symbol = '🎁';
            burstPalette = ['#ff6b6b', '#fcc419', '#cc5de8', '#339af0']; // 礼盒彩带碎屑
        } else if (roll < 0.40) {
            symbol = '🧀';
            burstPalette = ['#ffd43b', '#fab005', '#fff3bf', '#fd7e14']; // 金黄奶酪碎屑
        } else if (roll < 0.65) {
            symbol = '✦';
        }

        const flake = document.createElement('div');
        flake.className = 'pixel-snowflake';
        flake.innerText = symbol;

        const leftPct = 6 + Math.random() * 88;
        const sizePx = Math.random() > 0.5 ? 30 : 24;
        const durationSec = 7 + Math.random() * 5;

        flake.style.left = `${leftPct}%`;
        flake.style.fontSize = `${sizePx}px`;
        flake.style.animationDuration = `${durationSec}s`;

        // 点击任意图案 -> 原地爆开成 8 颗专属配色的方格像素碎屑！
        flake.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const rect = flake.getBoundingClientRect();
            const layerRect = this.layerEl.getBoundingClientRect();
            const cx = rect.left - layerRect.left + rect.width / 2;
            const cy = rect.top - layerRect.top + rect.height / 2;

            flake.remove();
            this._burstPixelParticles(cx, cy, burstPalette);
            if (navigator.vibrate) { try { navigator.vibrate(12); } catch (err) {} }
        });

        flake.addEventListener('animationend', () => flake.remove());
        this.layerEl.appendChild(flake);
    },

    // 根据图案专属配色，在点击坐标 (cx, cy) 爆裂出 8 颗复古方格像素碎屑
    _burstPixelParticles(cx, cy, colors) {
        if (!this.layerEl) return;
        const palette = colors || ['#74c0fc', '#a5d8ff', '#ffffff', '#38d9a9', '#ffe066'];
        const count = 8;

        for (let i = 0; i < count; i++) {
            const p = document.createElement('div');
            p.className = 'pixel-snow-spark';
            const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.4 - 0.2);
            const dist = 24 + Math.random() * 28;
            const dx = Math.round(Math.cos(angle) * dist);
            const dy = Math.round(Math.sin(angle) * dist);

            p.style.left = `${cx}px`;
            p.style.top = `${cy}px`;
            p.style.backgroundColor = palette[i % palette.length];
            p.style.setProperty('--dx', `${dx}px`);
            p.style.setProperty('--dy', `${dy}px`);

            p.addEventListener('animationend', () => p.remove());
            this.layerEl.appendChild(p);
        }
    }
};
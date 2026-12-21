// pixelRunner.js - RoD 独立极客彩蛋插件：原创像素小机器人跳 Bug 游戏 (UniBot Runner v2.8.5)
// 100% 纯原生 Canvas 像素矩阵绘制，0 外部素材，0 版权风险；打开文档或开始写作时自动休眠 (0 CPU 消耗)
const PixelRunner = {
    wrapEl: null,
    canvas: null,
    ctx: null,
    rafId: null,

    isPlaying: false,
    isGameOver: false,
    score: 0,
    highScore: 0,
    speed: 3.8,
    frameCount: 0,

    // 小机器人物理状态
    bot: { x: 36, y: 84, w: 18, h: 20, vy: 0, gravity: 0.58, jumpPower: -9.8, groundY: 84, onGround: true },
    obstacles: [],

    // 原创像素矩阵 (8x8): 蓝白 UniBot 机器人 & 红色 Bug 虫子
    botSprite: [
        '00111100',
        '01111110',
        '11211211',
        '11111111',
        '00111100',
        '01133110',
        '01011010',
        '01000010'
    ],
    bugSprite: [
        '10000001',
        '01111110',
        '11211211',
        '11111111',
        '01111110',
        '10100101',
        '00100100',
        '00000000'
    ],

    init() {
        this.highScore = parseInt(localStorage.getItem('unidoc_unibot_hi') || '0', 10);
        this._mountUI();
        this._bindEvents();
        this.checkVisibility();
    },

    _mountUI() {
        const editorContainer = document.getElementById('editor-container');
        if (!editorContainer || document.getElementById('unibot-runner-wrap')) return;

        const wrap = document.createElement('div');
        wrap.id = 'unibot-runner-wrap';
        wrap.className = 'unibot-runner-wrap mx-auto text-center d-none';
        wrap.setAttribute('contenteditable', 'false');
        wrap.innerHTML = `
            <div class="d-flex justify-content-between align-items-center px-2 mb-1 text-body-secondary font-monospace" style="font-size: 11px;">
                <span><i class="fa-solid fa-robot text-primary me-1"></i>UniBot 跳 Bug 摸鱼舱</span>
                <span id="unibot-score-display">HI 00000  00000</span>
            </div>
            <canvas id="unibot-canvas" width="360" height="120" class="rounded border shadow-sm w-100" style="max-width: 440px; cursor: pointer; touch-action: manipulation;"></canvas>
            <div class="text-muted mt-1" style="font-size: 11px;">
                点击画面或按 <kbd>Space</kbd> 跳跃躲避 Bug · 开始写作后自动隐藏
            </div>
        `;

        editorContainer.appendChild(wrap);
        this.wrapEl = wrap;
        this.canvas = wrap.querySelector('#unibot-canvas');
        this.ctx = this.canvas.getContext('2d');
        this._updateScoreText();
        this._drawStaticFrame('点击画面 / 按空格起跳');
    },

    // 根据当前状态智能决定显示或彻底休眠隐藏
    checkVisibility() {
        if (!this.wrapEl) return;
        const hasOpenFile = (typeof AppState !== 'undefined' && Boolean(AppState.currentFilePath));
        const hasDraftText = (typeof EditorManager !== 'undefined' && EditorManager.canvas && EditorManager.canvas.textContent.trim().length > 0);
        const hasDraftMedia = (typeof EditorManager !== 'undefined' && EditorManager.canvas && Boolean(EditorManager.canvas.querySelector('img, video, iframe')));

        if (hasOpenFile || hasDraftText || hasDraftMedia) {
            this.hideAndSleep();
        } else {
            this.wrapEl.classList.remove('d-none');
            if (!this.isPlaying && !this.isGameOver) {
                this._drawStaticFrame('点击画面 / 按空格起跳');
            }
        }
    },

    hideAndSleep() {
        this.isPlaying = false;
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.wrapEl?.classList.add('d-none');
    },

    _triggerJumpOrStart() {
        if (!this.wrapEl || this.wrapEl.classList.contains('d-none')) return;

        if (!this.isPlaying || this.isGameOver) {
            this._startGame();
            return;
        }
        if (this.bot.onGround) {
            this.bot.vy = this.bot.jumpPower;
            this.bot.onGround = false;
            if (navigator.vibrate) { try { navigator.vibrate(10); } catch (e) {} }
        }
    },

    _startGame() {
        this.isPlaying = true;
        this.isGameOver = false;
        this.score = 0;
        this.speed = 3.8;
        this.frameCount = 0;
        this.obstacles = [];
        this.bot.y = this.bot.groundY;
        this.bot.vy = this.bot.jumpPower;
        this.bot.onGround = false;

        if (typeof TelemetryManager !== 'undefined') TelemetryManager.recordAction('EASTER_EGG_UNIBOT_PLAY');
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this._loop();
    },

    _loop() {
        if (!this.isPlaying) return;
        this.frameCount++;

        // 1. 更新小机器人跳跃物理
        this.bot.vy += this.bot.gravity;
        this.bot.y += this.bot.vy;
        if (this.bot.y >= this.bot.groundY) {
            this.bot.y = this.bot.groundY;
            this.bot.vy = 0;
            this.bot.onGround = true;
        }

        // 2. 随机生成红色 Bug 障碍物 (随分数略微提速)
        if (this.frameCount % Math.max(48, Math.round(92 - this.speed * 5)) === 0) {
            if (Math.random() > 0.22) {
                const isTall = Math.random() > 0.65;
                this.obstacles.push({
                    x: this.canvas.width + 10,
                    y: isTall ? this.bot.groundY - 4 : this.bot.groundY + 4,
                    w: 16,
                    h: isTall ? 22 : 16,
                    type: isTall ? '404' : 'bug'
                });
            }
        }

        // 3. 移动障碍物与碰撞检测
        for (let i = this.obstacles.length - 1; i >= 0; i--) {
            const obs = this.obstacles[i];
            obs.x -= this.speed;
            if (obs.x + obs.w < 0) {
                this.obstacles.splice(i, 1);
                continue;
            }
            // 留出 3px 宽容碰撞边距，手感更友好
            if (
                this.bot.x + 3 < obs.x + obs.w - 3 &&
                this.bot.x + this.bot.w - 3 > obs.x + 3 &&
                this.bot.y + 3 < obs.y + obs.h - 2 &&
                this.bot.y + this.bot.h - 2 > obs.y + 2
            ) {
                this._gameOver();
                return;
            }
        }

        // 4. 计分与难度平滑递增
        if (this.frameCount % 6 === 0) {
            this.score++;
            if (this.score % 120 === 0 && this.speed < 7.2) this.speed += 0.35;
            this._updateScoreText();
        }

        this._renderFrame();
        this.rafId = requestAnimationFrame(() => this._loop());
    },

    _gameOver() {
        this.isPlaying = false;
        this.isGameOver = true;
        if (this.score > this.highScore) {
            this.highScore = this.score;
            localStorage.setItem('unidoc_unibot_hi', String(this.highScore));
        }
        this._updateScoreText();
        if (navigator.vibrate) { try { navigator.vibrate([25, 40, 25]); } catch (e) {} }
        this._renderFrame();
        this._drawOverlayText('BUG CRASH! 点击或按空格重来');
    },

    _updateScoreText() {
        const el = document.getElementById('unibot-score-display');
        if (!el) return;
        const pad = (n) => String(n).padStart(5, '0');
        el.innerText = `HI ${pad(this.highScore)}   ${pad(this.score)}`;
    },

    _drawSprite(matrix, x, y, scale, palette) {
        for (let r = 0; r < matrix.length; r++) {
            for (let c = 0; c < matrix[r].length; c++) {
                const ch = matrix[r][c];
                if (ch !== '0' && palette[ch]) {
                    this.ctx.fillStyle = palette[ch];
                    this.ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
                }
            }
        }
    },

    _renderFrame() {
        const ctx = this.ctx;
        const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';
        ctx.fillStyle = isDark ? '#1a1d20' : '#f8f9fa';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        // 地面像素虚线轨道
        ctx.fillStyle = isDark ? '#495057' : '#adb5bd';
        ctx.fillRect(0, 104, this.canvas.width, 2);
        const dashOffset = (this.frameCount * this.speed) % 24;
        for (let gx = -dashOffset; gx < this.canvas.width; gx += 24) {
            ctx.fillRect(gx, 110, 8, 2);
        }

        // 绘制原创像素小机器人 (跑步腿部微摆动效)
        const legBob = (this.bot.onGround && this.isPlaying && Math.floor(this.frameCount / 6) % 2 === 0) ? -1 : 0;
        this._drawSprite(this.botSprite, this.bot.x, this.bot.y + legBob, 2.5, {
            '1': '#0d6efd',
            '2': '#ffffff',
            '3': '#0dcaf0'
        });

        // 绘制障碍物 (红色像素 Bug 或 404 块)
        this.obstacles.forEach(obs => {
            if (obs.type === 'bug') {
                this._drawSprite(this.bugSprite, obs.x, obs.y, 2.2, { '1': '#dc3545', '2': '#ffc107' });
            } else {
                ctx.fillStyle = '#fd7e14';
                ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 8px monospace';
                ctx.fillText('404', obs.x + 1, obs.y + 13);
            }
        });
    },

    _drawStaticFrame(hintText) {
        this._renderFrame();
        this._drawOverlayText(hintText);
    },

    _drawOverlayText(text) {
        const ctx = this.ctx;
        const isDark = document.documentElement.getAttribute('data-bs-theme') === 'dark';
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.75)' : 'rgba(33,37,41,0.75)';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(text, this.canvas.width / 2, 46);
        ctx.textAlign = 'left';
    },

    _bindEvents() {
        // 手机点击画面或 PC 点击画面起跳
        this.canvas?.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            this._triggerJumpOrStart();
        });

        // PC 端在空白页未打字时，按空格或上箭头起跳
        window.addEventListener('keydown', (e) => {
            if (!this.wrapEl || this.wrapEl.classList.contains('d-none')) return;
            const inEditor = document.activeElement && document.activeElement.closest('#unidoc-canvas');
            if (inEditor) return; // 正在打字时绝不抢空格键！
            if (e.code === 'Space' || e.code === 'ArrowUp') {
                e.preventDefault();
                this._triggerJumpOrStart();
            }
        });
    }
};
// sw.js - UniDoc Editor PWA Service Worker | @version v4.0.0-zero-deps
const CACHE_NAME = 'unidoc-cache-v4.0.0-zero-deps';

const CORE_ASSETS = [
    './',
    './index.html',
    './style.css',
    './manifest.json',
    './icon.svg',
    './uiKit.js',
    './toast.js',
    './modal.js',
    './token.js',
    './api.js',
    './syncManager.js',
    './toolbarManager.js',
    './settingsManager.js',
    './charPicker.js',
    './clipboardManager.js',
    './exportManager.js',
    './garbageCollector.js',
    './connector.js',
    './editor.js',
    './workbenchDrawer.js',
    './fileTree.js',
    './main.js'
];

// 1. 安装阶段：预缓存核心资产并立即接管
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            // 逐个安全缓存，避免单个可选图标缺失导致整个 SW 安装中断
            await Promise.allSettled(
                CORE_ASSETS.map((url) => cache.add(url))
            );
        })
    );
});

// 2. 激活阶段：彻底清理所有旧版本缓存（如 v2.9.0 / v3.x）
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((oldKey) => caches.delete(oldKey))
            )
        ).then(() => self.clients.claim())
    );
});

// 3. 请求拦截：绝不拦截 GitHub API 与写操作；同源核心代码网络优先，离线回退缓存
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);

    // 放行 GitHub API 与非 HTTP(S) 协议
    if (!url.protocol.startsWith('http') || url.hostname === 'api.github.com') {
        return;
    }

    // 同源应用文件：网络优先，成功后刷新缓存，断网时无缝回退缓存
    if (url.origin === self.location.origin) {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.status === 200 && res.type === 'basic') {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                })
                .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
        );
        return;
    }

    // 外部静态 CDN（FontAwesome / marked / js-base64）：缓存优先，离线可用
    event.respondWith(
        caches.match(req).then((cached) => {
            if (cached) return cached;
            return fetch(req).then((res) => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                }
                return res;
            });
        })
    );
});
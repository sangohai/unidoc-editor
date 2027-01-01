// sw.js - UniDoc Editor PWA Service Worker | @version v4.1.0-workbench-pro
const CACHE_NAME = 'unidoc-cache-v4.1.0-workbench-pro';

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
    './fileTree.js',
    './main.js',
    './workbench/wbCore.js',
    './workbench/wbPromptEngine.js',
    './workbench/wbDrawer.js'
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            await Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)));
        })
    );
});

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

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (!url.protocol.startsWith('http') || url.hostname === 'api.github.com') {
        return;
    }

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
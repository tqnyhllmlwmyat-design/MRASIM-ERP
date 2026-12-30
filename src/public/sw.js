const base = new URL(self.registration.scope);
const cachePrefix = `mrasim-shell:${base.pathname}:`;
const cacheName = `${cachePrefix}48-final-repair-2`;
const shell = new URL('index.php', base);

const assets = new Set([
    'manifest.webmanifest',
    'css/base.css', 'css/admin.css', 'css/portals.css', 'css/print.css',
    'js/main.js', 'js/shared.js', 'js/admin.js', 'js/admin-screens.js', 'js/admin-governance.js','js/admin-branch-sync.js','js/admin-branch-seed.js','js/admin-branch-credential.js','js/admin-central-topology.js','js/admin-central-fence.js','js/admin-branch-offline-lease.js','js/admin-branch-lease-renewal.js',
    'js/portals.js', 'js/portal-common.js', 'js/portal-public.js', 'js/portal-identity.js',
    'js/portal-private.js', 'js/remote-booking-ui.js', 'js/branch-external-ui.js', 'js/native-files.js', 'js/offline.js', 'js/print.js',
    'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
    'assets/cairo-ar.woff2', 'assets/cairo-lat.woff2', 'assets/dm-sans.woff2',
    'assets/hall.webp', 'assets/banquet.webp', 'assets/royal.webp', 'assets/romance.webp',
    'assets/reception.webp', 'assets/garden.webp', 'assets/ceremony.webp', 'assets/table.webp',
]);

const mime = {
    css: /^text\/css\b/i,
    js: /^(text|application)\/(javascript|ecmascript)\b/i,
    webmanifest: /^application\/(manifest\+json|json)\b/i,
    png: /^image\/png\b/i,
    webp: /^image\/webp\b/i,
    woff2: /^(font\/woff2|application\/(font-woff2|octet-stream))\b/i,
};

function anonymousFetch(url) {
    return fetch(url, {credentials: 'omit', mode: 'same-origin', cache: 'reload', redirect: 'error'});
}

function loadAsset(path) {
    return anonymousFetch(new URL(path, base));
}

function canCacheAsset(path, response) {
    const extension = path.split('.').pop();
    return response.ok && mime[extension]?.test(response.headers.get('Content-Type') || '');
}

async function primeCache() {
    const cache = await caches.open(cacheName);
    const tasks = [...assets].map(async path => {
        const response = await loadAsset(path);
        if (canCacheAsset(path, response)) await cache.put(new URL(path, base), response);
    });
    tasks.push((async () => {
        const response = await anonymousFetch(shell);
        if (response.ok && response.headers.get('X-Mrasim-Public-Shell') === '1' && /^text\/html\b/i.test(response.headers.get('Content-Type') || '')) {
            await cache.put(shell, response);
        }
    })());
    await Promise.allSettled(tasks);
}

self.addEventListener('install', event => {
    event.waitUntil(primeCache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

async function networkPage(request) {
    try {
        return await fetch(request);
    } catch {
        const cache = await caches.open(cacheName);
        const response = await cache.match(shell);
        if (response) return response;
        const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مراسيم</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fffdf9;color:#0c2f27;font:1.05rem system-ui,sans-serif}main{max-width:32rem;padding:2rem}a{display:inline-block;background:#0c2f27;color:#fffdf9;padding:.65rem 1rem;border-radius:.6rem;text-decoration:none}</style><main><h1>الاتصال غير متاح</h1><p>أعد الاتصال بالشبكة ثم افتح مراسيم لمتابعة عملك.</p><a href="./">إعادة المحاولة</a></main></html>`;
        return new Response(html, {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"}});
    }
}

async function staticAsset(request, path) {
    const cache = await caches.open(cacheName);
    const key = new URL(request.url);
    try {
        const response = await anonymousFetch(key);
        if (canCacheAsset(path, response)) { await cache.put(key, response.clone()); return response; }
        return (await cache.match(key)) || (!key.search && await cache.match(new URL(path,base))) || response;
    } catch {
        return (await cache.match(key)) || (!key.search && await cache.match(new URL(path,base))) || fetch(request);
    }
}

self.addEventListener('fetch', event => {
    const {request} = event;
    if (request.method !== 'GET' || request.headers.has('Authorization') || request.headers.has('Range')) return;
    const url = new URL(request.url);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
    const path = url.pathname.slice(base.pathname.length);
    if (request.mode === 'navigate') {
        if (path === '' || path === 'index.php') event.respondWith(networkPage(request));
        return;
    }
    if (assets.has(path) && [...url.searchParams.keys()].every(key => key === 'v')) {
        event.respondWith(staticAsset(request, path));
    }
});

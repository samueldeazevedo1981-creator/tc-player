/* TRUCKER CAP PLAYER - OFFLINE FIRST
   Correção: o app nunca deve depender da internet depois de instalado.
   Estratégia: navegação e arquivos essenciais vêm primeiro do cache.
*/
const CACHE_NAME = 'trucker-cap-player-20-offline-first-v2';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './icon-192.png',
  './README_TESTE.txt'
];

async function cacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(APP_SHELL.map(async (url) => {
    try {
      const req = new Request(url, { cache: 'reload' });
      const res = await fetch(req);
      if (res && res.ok) await cache.put(url, res.clone());
    } catch (e) {
      // Se algum item falhar, não aborta a instalação do offline.
    }
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.disable(); } catch (e) {}
    }
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => key === CACHE_NAME ? null : caches.delete(key)));
    await self.clients.claim();
  })());
});

async function cachedIndex() {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match('./index.html')) ||
         (await caches.match('./index.html', { ignoreSearch: true })) ||
         (await cache.match('./'));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isNavigation = req.mode === 'navigate' ||
    req.destination === 'document' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  // App de palco: tela principal SEMPRE cache-first.
  if (isNavigation) {
    event.respondWith((async () => {
      const cached = await cachedIndex();
      if (cached) {
        // Atualiza em segundo plano se houver internet, sem travar abertura offline.
        fetch(req).then(async (fresh) => {
          if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('./index.html', fresh.clone());
            await cache.put('./', fresh.clone());
          }
        }).catch(() => {});
        return cached;
      }
      // Primeiro acesso sem cache: tenta rede. Depois disso, fica offline.
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE_NAME);
        if (fresh && fresh.ok) await cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (e) {
        return new Response('Trucker Cap Player precisa ser aberto uma vez com internet para instalar o modo offline.', {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // Arquivos locais essenciais: cache-first.
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok && url.origin === self.location.origin) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(req, fresh.clone());
      }
      return fresh;
    } catch (e) {
      return new Response('', { status: 204 });
    }
  })());
});

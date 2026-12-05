const SHELL = 'tailai-shell-1.0.0-oss';
const STATIC = 'tailai-static-1.0.0-oss';
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const {scope,id}=event.notification.data||{};
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(item=>new URL(item.url).origin===self.location.origin);
    if(!client)return self.clients.openWindow('/');
    await client.focus();client.postMessage({type:'tailai_open_task',scope,id});
  })());
});
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(key => /^tailai-(shell|static)-/.test(key) && ![SHELL, STATIC].includes(key));
  await Promise.all(old.map(key => caches.delete(key)));
  await self.clients.claim();
})()));

async function fetchAndStore(bucket, request, options) {
  const response = await fetch(request, options);
  if (response.ok) await caches.open(bucket).then(cache => cache.put(request, response.clone())).catch(() => {});
  return response;
}
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url), path = url.pathname;
  if (request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|ws)(\/|$)/.test(path)) return;
  if (request.mode === 'navigate' || ['/', '/index.html'].includes(path) || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(fetchAndStore(SHELL, request, {cache:'no-cache'}).catch(async error => {
      const cached = await (await caches.open(SHELL)).match(request);
      if (cached) return cached;
      throw error;
    }));
  } else if (/^\/static\/(fonts\/|icon\.svg$|apple-touch-icon\.png$)/.test(path) || /\.woff2?$/.test(path) || path === '/manifest.webmanifest' || (path.startsWith('/static/') && url.searchParams.has('v'))) {
    event.respondWith(caches.open(STATIC).then(cache => cache.match(request)).then(hit => hit || fetchAndStore(STATIC, request)));
  }
});

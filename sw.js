/* ملفات المرضى — offline shell */
const CACHE = 'gamal-patients-v26';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './fonts/montserrat-400.woff2',
  './fonts/montserrat-600.woff2',
  './fonts/montserrat-700.woff2',
  './fonts/montserrat-900.woff2',
  './icons/mark.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

/* التثبيت بيجيب كل الملفات من الشبكة نفسها (cache:'reload') عشان نضمن إن كل الملفات
   اللي في النسخة الجديدة من نفس البناء بالظبط — مفيش app.js قديم مع index.html جديد. */
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // بنخزّن بس الردود السليمة: لو الشبكة رجّعت خطأ (500 مثلاً) وقت التثبيت،
    // متخزّنوش — وإلا التطبيق يفضل يحمّل صفحة خطأ من الكاش للأبد.
    await Promise.all(ASSETS.map(async u => {
      try {
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (res && res.ok) await c.put(u, res.clone());
      } catch (err) {}
    }));
    await self.skipWaiting();
  })().catch(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // التنقّل بيتقدّم من الكاش المتسق بتاع النسخة الحالية. التحديث بيحصل بنزول sw.js جديد،
  // مش بخلط ملف من الشبكة مع ملفات قديمة.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const c = await caches.open(CACHE);
        const hit = (await c.match('./index.html')) || (await c.match('./'));
        if (hit && hit.ok) return hit;
      } catch (err) {}
      // مفيش نسخة سليمة في الكاش → نجيب من الشبكة، ولو فشلت نرجّع أي حاجة متخزنة
      try { return await fetch(req); }
      catch (err) {
        const c = await caches.open(CACHE);
        return (await c.match('./index.html')) || (await c.match('./')) || new Response('', { status: 504 });
      }
    })());
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => {
      if (hit && hit.ok) return hit;
      return fetch(req).catch(() => hit || new Response('', { status: 504 }));
    })
  );
});

// Homefarer's service worker. It shows Web Push notifications and opens the
// app where they point, and it keeps the app itself (its page, code, fonts and
// pictures) on the device so the app opens with no connection.
//
// It never stores anything from /api or shared links: the household's data is
// kept by the app's own offline cache, which signing out clears.
//
// The file keeps its old name so browsers that already have it for
// notifications pick up this version as an update.

const SHELL = 'homefarer-shell-v2';
const CODE = 'homefarer-code-v1';
const KEEP = [SHELL, CODE];

// Pages are tried on the network first, but a shop's weak signal shouldn't keep the app from opening.
const NETWORK_WAIT_MS = 4000;

const ICONS = ['/manifest.webmanifest', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/badge-96.png', '/favicon.ico'];

/** Paths the worker leaves alone: the API, and shared links, which are rendered per link by the server. */
function passThrough(url) {
  return url.pathname.startsWith('/api/') || url.pathname === '/api' || url.pathname.startsWith('/s/');
}

/** Built files carry a hash in their name, so a cached copy is never out of date. */
function hashed(url) {
  return url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/');
}

/**
 * Stores the app's page and every code file the build made (the server lists
 * them), so any screen opens offline, not just ones already visited. Old code
 * files from earlier versions are removed.
 */
async function saveApp(page) {
  const shell = await caches.open(SHELL);
  const html = page ?? (await fetch('/', { cache: 'no-store' }));
  if (!html.ok) return;
  await shell.put('/', html.clone());

  const list = await fetch('/precache.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { files: [] }))
    .catch(() => ({ files: [] }));
  const files = Array.isArray(list.files) ? list.files.filter((f) => typeof f === 'string' && f.startsWith('/')) : [];
  if (!files.length) return;

  const code = await caches.open(CODE);
  const wanted = new Set(files.map((f) => new URL(f, self.location.origin).href));
  for (const req of await code.keys()) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/_expo/static/') && !wanted.has(req.url)) await code.delete(req);
  }
  const missing = [];
  for (const f of files) if (!(await code.match(f))) missing.push(f);
  // A few at a time, so a phone on a slow connection isn't flooded.
  for (let i = 0; i < missing.length; i += 6) {
    await Promise.all(
      missing.slice(i, i + 6).map((f) =>
        fetch(f)
          .then((r) => (r.ok ? code.put(f, r) : undefined))
          .catch(() => undefined),
      ),
    );
  }
  await Promise.all(
    ICONS.map((f) =>
      fetch(f, { cache: 'no-store' })
        .then((r) => (r.ok ? shell.put(f, r) : undefined))
        .catch(() => undefined),
    ),
  );
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(saveApp().catch(() => undefined));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('homefarer-') && !KEEP.includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

/** The network's answer, or null if it fails or takes too long. A late answer still updates the stored page. */
function networkOrNull(request, onLateAnswer) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      resolve(null);
    }, NETWORK_WAIT_MS);
    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        if (settled) onLateAnswer(res);
        else {
          settled = true;
          resolve(res);
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(null);
        }
      });
  });
}

async function openPage(event) {
  const refresh = (res) => {
    if (res && res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
      event.waitUntil(saveApp(res.clone()).catch(() => undefined));
    }
  };
  const res = await networkOrNull(event.request, refresh);
  if (res) {
    refresh(res);
    return res;
  }
  // Every screen is the same page; the app picks the screen from the address.
  const cached = await caches.match('/', { cacheName: SHELL });
  return cached || Response.error();
}

async function builtFile(request) {
  const code = await caches.open(CODE);
  const cached = await code.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) await code.put(request, res.clone());
  return res;
}

async function networkFirst(request) {
  try {
    return await fetch(request);
  } catch (e) {
    // Pages link the icons with a version (`?v=2`) so phones fetch them again after a change; offline, any copy will do.
    const cached = await caches.match(request, { cacheName: SHELL, ignoreSearch: true });
    if (cached) return cached;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || passThrough(url)) return;
  if (request.mode === 'navigate') event.respondWith(openPage(event));
  else if (hashed(url)) event.respondWith(builtFile(request));
  else if (ICONS.includes(url.pathname)) event.respondWith(networkFirst(request));
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Homefarer', {
      body: data.body || '',
      tag: data.tag,
      icon: '/icon-192.png?v=2',
      badge: '/badge-96.png?v=2',
      data: { url: typeof data.url === 'string' ? data.url : '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever opens pages of this app.
  const url = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (new URL(w.url).origin === url.origin && 'focus' in w) {
          return w.navigate(url.href).then((c) => (c || w).focus());
        }
      }
      return self.clients.openWindow(url.href);
    }),
  );
});

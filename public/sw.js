const CACHE_NAME = 'dirole-v1.3.1';
const ASSETS_TO_CACHE = [
    '/index.html',
    '/manifest.json',
    '/icon-192.png',
    '/icon-512.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(ASSETS_TO_CACHE))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((cacheNames) =>
                Promise.all(
                    cacheNames.map((cacheName) => {
                        if (cacheName !== CACHE_NAME) {
                            return caches.delete(cacheName);
                        }
                        return undefined;
                    })
                )
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const url = new URL(event.request.url);

    // Skip interception for external APIs/CDNs
    if (url.origin !== self.location.origin) {
        return;
    }

    // Never cache OAuth / verification callbacks or URLs containing auth codes/tokens
    if (
        url.pathname === '/auth-redirect.html' ||
        url.searchParams.has('code') ||
        url.searchParams.has('token')
    ) {
        return;
    }

    // Network-First for HTML / navigation requests so new deploys never serve stale index.html
    const isNavigation =
        event.request.mode === 'navigate' ||
        event.request.destination === 'document' ||
        url.pathname === '/' ||
        url.pathname === '/index.html';

    if (isNavigation) {
        event.respondWith(
            fetch(event.request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                        const clone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
                    }
                    return networkResponse;
                })
                .catch(() => caches.match(event.request).then((cached) => cached || caches.match('/index.html')))
        );
        return;
    }

    // Stale-While-Revalidate for local static assets
    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            const networkFetch = fetch(event.request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                        const clone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
                    }
                    return networkResponse;
                })
                .catch(() => cachedResponse || new Response('Offline', { status: 503, statusText: 'Service Unavailable' }));

            return cachedResponse || networkFetch;
        })
    );
});

// Handle incoming Push messages
self.addEventListener('push', (event) => {
    let data = {};
    try {
        data = event.data ? event.data.json() : {};
    } catch {
        data = { body: event.data ? event.data.text() : '' };
    }

    const title = data.title || 'Dirole';
    const options = {
        body: data.body || 'Nova atualização no rolê!',
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        vibrate: [100, 50, 100],
        data: {
            url: data.url || '/'
        },
        actions: [
            { action: 'open', title: 'Ver Agora' }
        ]
    };

    event.waitUntil(self.registration.showNotification(title, options));
});

// Handle Notification Clicks
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const rawUrl = (event.notification.data && event.notification.data.url) || '/';
    let safePath = '/';
    try {
        const parsed = new URL(rawUrl, self.location.origin);
        if (parsed.origin === self.location.origin) {
            safePath = parsed.pathname + parsed.search + parsed.hash;
        }
    } catch {
        safePath = '/';
    }

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if (client.url && 'focus' in client) {
                    if ('navigate' in client && safePath !== '/') {
                        client.navigate(safePath).catch(() => {});
                    }
                    return client.focus();
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(safePath);
            }
            return undefined;
        })
    );
});

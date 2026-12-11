// Vyasa push alerts — loaded into the app's service worker (see vite.config.ts).
// Shows the alert, and opens the right page when it's tapped.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data ? event.data.text() : 'Vyasa' }; }
  const title = data.title || 'Vyasa';
  const urgent = !!data.urgent;
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    silent: false,
    // Urgent ones (a patient waiting, a new booking or order) buzz hard and stay until tapped.
    vibrate: urgent ? [500, 200, 500, 200, 500, 200, 1000] : [200, 100, 200],
    requireInteraction: urgent,
    timestamp: Date.now(),
    data: { link: data.link || '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || '/';
  const url = new URL(link, self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const tab of tabs) {
      if (new URL(tab.url).origin === self.location.origin) {
        await tab.focus();
        if ('navigate' in tab) { try { await tab.navigate(url); } catch { /* cross-origin or not allowed */ } }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

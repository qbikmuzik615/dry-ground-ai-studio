/* Dry Ground Recovery — Web Push & Notification Click Service Worker Extension */

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Dry Ground Recovery',
    body: 'You have a new update in your Dry Ground Recovery portal.',
    tag: 'dryground-push',
    url: '/',
    category: 'general',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...parsed,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'dryground-push',
    renotify: true,
    data: {
      url: payload.url || '/',
      category: payload.category || 'general',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (targetUrl && targetUrl !== '/' && 'postMessage' in client) {
            client.postMessage({
              type: 'DRYGROUND_PUSH_NAVIGATE',
              url: targetUrl,
              category: event.notification.data?.category || 'general',
            });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

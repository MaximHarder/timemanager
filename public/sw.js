/* Timemanager Service Worker — Web Push + notification click */

function safeSameOriginPath(url) {
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) {
    return '/';
  }
  return url;
}

self.addEventListener('push', (event) => {
  let title = 'Arbeitszeit';
  let body = 'Erinnerung';
  let data = {};

  try {
    if (event.data) {
      const payload = event.data.json();
      title = payload.title || title;
      body = payload.body || body;
      data = payload.data || {};
    }
  } catch (_) {
    if (event.data) {
      body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      data,
      icon: '/logo192.png',
      badge: '/logo192.png',
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = safeSameOriginPath(
    event.notification.data && event.notification.data.url
  );

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

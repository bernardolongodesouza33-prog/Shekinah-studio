// Só cuida das notificações (não guarda o site em cache).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (_) { /* sem dados */ }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Shekinah Studio', {
    body: d.corpo || 'Você tem um horário marcado.', icon: 'img/icone-192.png', lang: 'pt-BR'
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(new URL('./#/meus', self.registration.scope).href));
});

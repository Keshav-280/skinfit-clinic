// Shows Kaiceo's alerts (new WhatsApp messages and ad leads), also when the page is closed.
self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data.json();
  } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(d.title || "Kaiceo", {
      body: d.body || "",
      tag: d.tag || "kaiceo",
      renotify: true,
      icon: "/branding/skinfit-doctor-logo.png",
      data: { url: d.url || "/crm" },
    })
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data.url;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).pathname === "/crm");
      return open ? open.focus().then((c) => c.navigate(url)) : self.clients.openWindow(url);
    })
  );
});

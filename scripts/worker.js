self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(key).then((cache) => cache.addAll(files))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith("krik-shell-") && n !== key)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    !files.includes(url.pathname)
  )
    return;
  event.respondWith(
    caches
      .open(key)
      .then(
        async (cache) =>
          (await cache.match(event.request)) ?? fetch(event.request),
      ),
  );
});

self.addEventListener("push", (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (
    message?.type !== "wicket" ||
    message.matchId !== "demo" ||
    !Number.isSafeInteger(message.seq) ||
    message.seq < 1
  )
    return;
  const tag = "demo-wicket-" + message.seq;
  event.waitUntil(
    self.registration.showNotification("Krikbuzz Live", {
      body: "Wicket on delivery #" + message.seq,
      tag,
      renotify: false,
      icon: "/mark.svg",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((open) => {
      const app = open.find((c) => c.url === self.location.origin + "/");
      return app ? app.focus() : self.clients.openWindow("/");
    }),
  );
});

const CACHE_NAME = "monster-gymrats-v2";
const APP_SHELL_URLS = [
  "/manifest.webmanifest",
  "/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheableRequest(request) {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  return APP_SHELL_URLS.includes(url.pathname) || url.pathname.startsWith("/_next/static/");
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached !== undefined) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  if (!isCacheableRequest(event.request)) return;
  event.respondWith(networkFirst(event.request));
});

function sanitizeNotificationPath(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.length === 0) return "/clubs";
  if (!rawUrl.startsWith("/") || rawUrl.startsWith("//") || rawUrl.startsWith("/\\")) {
    return "/clubs";
  }
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (
      resolved.origin !== self.location.origin ||
      !resolved.pathname.startsWith("/") ||
      resolved.pathname.startsWith("//")
    ) {
      return "/clubs";
    }
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return "/clubs";
  }
}

function parsePushData(data) {
  const fallback = {
    title: "Monster GymRats",
    body: "New Club activity",
    url: "/clubs",
    tag: undefined,
  };
  try {
    const payload = data.json();
    if (payload === null || typeof payload !== "object") return fallback;
    return {
      title:
        typeof payload.title === "string" && payload.title.length > 0
          ? payload.title
          : fallback.title,
      body:
        typeof payload.body === "string" && payload.body.length > 0 ? payload.body : fallback.body,
      url: sanitizeNotificationPath(payload.url),
      tag: typeof payload.tag === "string" && payload.tag.length > 0 ? payload.tag : undefined,
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      const text = data.text();
      return text.length > 0 ? { ...fallback, body: text } : fallback;
    }
    throw error;
  }
}

self.addEventListener("push", (event) => {
  if (event.data === null) return;
  const note = parsePushData(event.data);
  event.waitUntil(
    self.registration.showNotification(note.title, {
      body: note.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      ...(note.tag === undefined ? {} : { tag: note.tag }),
      data: { url: note.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath = sanitizeNotificationPath(event.notification.data?.url);
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientsList) => {
        for (const client of clientsList) {
          if ("navigate" in client && typeof client.navigate === "function") {
            await client.navigate(targetPath);
          }
          if ("focus" in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow(targetPath);
      }),
  );
});

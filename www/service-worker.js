const CACHE_NAME = "mask-my-text-v4";
const MAX_RUNTIME_ENTRIES = 100;

const BASE_PATH = (() => {
  const hostname = location.hostname;
  const pathname = self.location.pathname;

  if (hostname === "maskmytext.com" || hostname === "www.maskmytext.com") {
    return "";
  }

  if (pathname.includes("/maskmytext.com/")) {
    return "/maskmytext.com";
  }

  return "";
})();

// webpack.config.js puts every file of the build here, as [path, SHA-256]. The hash of a page is left
// out, because some proxies and virus scanners add to pages.
const FILES = BUILD_FILES;

const CACHEABLE_EXTENSIONS = new Set([
  ".html",
  ".js",
  ".css",
  ".wasm",
  ".json",
  ".png",
  ".svg",
]);

const CRITICAL_NETWORK_FIRST_PATHS = new Set([
  "/",
  "/index.html",
  "/bootstrap.js",
  "/app-init.js",
]);

/**
 * Saves this build's files, all of them or none: the scripts only work with the text core that they were
 * built with. For some minutes after a deployment, the browser's cache and the server's can still answer
 * with older files. Then installing fails, the previous worker stays, and the browser tries again later.
 */
async function cacheAssets(cache) {
  const requests = [["", ""], ...FILES].map(
    ([path, integrity]) =>
      new Request(`${BASE_PATH}/${path}`, { cache: "no-cache", integrity })
  );
  await cache.addAll(requests);
}

async function cleanupCaches(currentCache) {
  const cacheNames = await caches.keys();
  await Promise.all(
    cacheNames
      .filter((name) => name !== currentCache)
      .map((name) => caches.delete(name))
  );

  const cache = await caches.open(currentCache);
  const requests = await cache.keys();
  await Promise.all(
    requests
      .filter((request) =>
        request.url.includes("/maskmytext.com/maskmytext.com/")
      )
      .map((request) => cache.delete(request))
  );
}

async function notifyClients() {
  const clients = await self.clients.matchAll();
  await Promise.all(
    clients.map((client) =>
      client.postMessage({
        type: "CACHE_UPDATED",
        version: CACHE_NAME,
      })
    )
  );
}

function normalizePathname(pathname) {
  if (!BASE_PATH) {
    return pathname;
  }
  if (pathname === BASE_PATH) {
    return "/";
  }
  if (pathname.startsWith(`${BASE_PATH}/`)) {
    return pathname.slice(BASE_PATH.length);
  }
  return pathname;
}

function isCacheableRequest(request) {
  if (request.method !== "GET") {
    return false;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return false;
  }

  const normalizedPath = normalizePathname(url.pathname);
  if (normalizedPath.endsWith("/")) {
    return true;
  }

  for (const extension of CACHEABLE_EXTENSIONS) {
    if (normalizedPath.endsWith(extension)) {
      return true;
    }
  }

  return false;
}

function isCriticalNetworkFirstRequest(request) {
  if (request.method !== "GET") {
    return false;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return false;
  }

  return CRITICAL_NETWORK_FIRST_PATHS.has(normalizePathname(url.pathname));
}

async function pruneRuntimeCache(cache) {
  const requests = await cache.keys();
  if (requests.length <= MAX_RUNTIME_ENTRIES) {
    return;
  }

  const excessEntries = requests.length - MAX_RUNTIME_ENTRIES;
  const toDelete = requests.slice(0, excessEntries);
  await Promise.all(toDelete.map((request) => cache.delete(request)));
}

/**
 * Asks the server even if the browser's own cache has the file. For 10 minutes after a deployment, that
 * cache can mix files of two versions, and old scripts don't always work with new ones.
 */
function fetchCurrent(request) {
  return fetch(request, { cache: "no-cache" });
}

/**
 * Answers with the server's file, so that a new version starts right away, or with the saved one if the
 * server can't be reached. It saves nothing, because the saved files must stay one complete version.
 */
async function networkFirst(request) {
  try {
    return await fetchCurrent(request);
  } catch (error) {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }

    console.error("Network-first fetch failed:", error);
    return new Response("Offline - Resource not available", {
      status: 503,
      statusText: "Service Unavailable",
      headers: new Headers({
        "Content-Type": "text/plain",
      }),
    });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(cacheAssets));
  self.skipWaiting();
});

/**
 * Reloads those of `pages` that don't do it themselves. A working page reloads as soon as a new version
 * takes over (sw-register.js), except one that is still open from the very first visit. But a page can't
 * start if a worker from before 17 February 2026 answered with the scripts that it had saved: they ask
 * for a text core that is no longer on the server.
 */
async function reloadDeadPages(pages) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  for (const { id, url } of pages) {
    const page = await self.clients.get(id); // Nothing if it has reloaded.
    page?.navigate(url).catch((error) => console.error("Failed to reload:", error));
  }
}

async function activate() {
  const pages = await self.clients.matchAll({ type: "window" });
  await Promise.all([cleanupCaches(CACHE_NAME), notifyClients(), self.clients.claim()]);
  // Not awaited, because no page can load before this worker is active.
  reloadDeadPages(pages);
}

self.addEventListener("activate", (event) => event.waitUntil(activate()));

self.addEventListener("message", (event) => {
  if (event.data?.action === "skipWaiting") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetchCurrent(event.request).catch(async () => {
        const prefixedFallback = await caches.match(`${BASE_PATH}/`);
        if (prefixedFallback) {
          return prefixedFallback;
        }

        return caches.match("/");
      })
    );
    return;
  }

  if (isCriticalNetworkFirstRequest(event.request)) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request).then(async (cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      try {
        const response = await fetch(event.request);

        if (
          response &&
          response.status === 200 &&
          response.type === "basic" &&
          isCacheableRequest(event.request)
        ) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(event.request, response.clone());
          await pruneRuntimeCache(cache);
        }

        return response;
      } catch (error) {
        console.error("Fetch failed:", error);
        return new Response("Offline - Resource not available", {
          status: 503,
          statusText: "Service Unavailable",
          headers: new Headers({
            "Content-Type": "text/plain",
          }),
        });
      }
    })
  );
});

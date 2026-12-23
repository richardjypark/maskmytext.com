import { SW_EVENTS, SW_MESSAGES, SW_PATHS, SW_LOGS } from "./sw-constants.js";

function resolveServiceWorkerPath() {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;

  if (hostname === "maskmytext.com" || hostname === "www.maskmytext.com") {
    return SW_PATHS.PRODUCTION;
  }

  if (hostname.includes("github.io") && pathname.includes("/maskmytext.com/")) {
    return SW_PATHS.GITHUB_PAGES;
  }

  return SW_PATHS.DEVELOPMENT;
}

/**
 * Registers the service worker. As soon as a worker takes over, it tells the open pages which version of
 * the site it has saved. A page of another `version` then calls `onUpdate`.
 * @param {{ version: string, onUpdate: () => void }} options
 */
export async function registerServiceWorker({ version, onUpdate }) {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  navigator.serviceWorker.addEventListener(SW_EVENTS.MESSAGE, (event) => {
    if (event.data?.type === SW_MESSAGES.CACHE_UPDATED && event.data.version !== version) {
      onUpdate();
    }
  });

  try {
    const scriptPath = resolveServiceWorkerPath();
    console.log(SW_LOGS.REGISTRATION_START, scriptPath);
    await navigator.serviceWorker.register(scriptPath);
    console.log(SW_LOGS.REGISTRATION_SUCCESS);
  } catch (error) {
    console.error(SW_LOGS.REGISTRATION_FAILED, error);
  }
}

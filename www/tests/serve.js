const { existsSync, readFileSync } = require("node:fs");
const { createServer } = require("node:http");
const path = require("node:path");

const DIST = path.join(__dirname, "../dist");
const TYPES = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

/** The file `name` of the current build, if it has one. */
function current(name) {
  const file = path.join(DIST, name);
  return existsSync(file) ? readFileSync(file) : undefined;
}

/**
 * Starts a server that answers with what `site.read(name)` gives. Its files are never in the browser's
 * own cache, as when that has expired, so only the service worker can have saved them. Another `caching`
 * header changes that.
 */
async function serve(site, caching = "no-store") {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const name = pathname === "/" ? "index.html" : pathname.slice(1);
    const body = await site.read(name);
    if (body === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": TYPES[path.extname(name)], "cache-control": caching });
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, "localhost", resolve));
  return server;
}

module.exports = { DIST, current, serve };

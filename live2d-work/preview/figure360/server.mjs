import { createServer, get } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const three = resolve(here, "../node_modules/three");
const pages = new Map([
  ["/", "index.html"],
  ["/viewer.mjs", "viewer.mjs"],
  ["/pose.mjs", "pose.mjs"],
  ["/Boromar.glb", "Boromar.glb"],
  ["/layers", "../layers/index.html"],
  ["/layers/", "../layers/index.html"],
  ["/layers/viewer.mjs", "../layers/viewer.mjs"],
  ["/layers/pose.mjs", "../layers/pose.mjs"],
  ["/layers/renderer.mjs", "../layers/renderer.mjs"],
  ["/layers/art.png", "../layers/art.png"],
  ["/layers/art.json", "../layers/art.json"],
]);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".json": "application/json",
};

function asset(path) {
  if (pages.has(path)) return resolve(here, pages.get(path));
  for (const [prefix, root] of [
    ["/three/", resolve(three, "build")],
    ["/addons/", resolve(three, "examples/jsm")],
  ]) {
    if (!path.startsWith(prefix) || !path.endsWith(".js")) continue;
    const file = resolve(root, path.slice(prefix.length));
    if (file.startsWith(root + sep)) return file;
  }
}

function events(path, response) {
  const upstream = get("http://127.0.0.1:17838" + path, (stream) => {
    response.writeHead(stream.statusCode, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
    });
    stream.on("error", () => response.destroy());
    stream.pipe(response);
  });
  response.on("close", () => upstream.destroy());
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(503);
    response.end();
  });
}

export function startFigureServer(port = 17848) {
  const server = createServer(async (request, response) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405);
        response.end();
        return;
      }
      const path = new URL(request.url, "http://127.0.0.1").pathname;
      if (path === "/health") {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end('{"service":"Boromar 360"}');
        return;
      }
      if (path === "/motion/live" || path === "/studio/live") {
        events(path, response);
        return;
      }
      const file = asset(path);
      if (!file) {
        response.writeHead(404);
        response.end();
        return;
      }
      const info = await stat(file);
      response.writeHead(200, {
        "Content-Type": mime[extname(file)],
        "Content-Length": info.size,
        "Cache-Control": "no-cache",
      });
      if (request.method === "HEAD") response.end();
      else
        createReadStream(file)
          .on("error", () => response.destroy())
          .pipe(response);
    } catch {
      if (!response.headersSent) response.writeHead(404);
      response.end();
    }
  });
  server.on("error", (error) => console.warn("Boromar 360 listener:", error.message));
  return server.listen(port, "127.0.0.1");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  startFigureServer(Number(process.env.BOROMAR_360_PORT ?? 17848));
}

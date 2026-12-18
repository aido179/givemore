import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("dist");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function cacheControl(file) {
  const relative = path.relative(root, file);
  if (relative.startsWith(`assets${path.sep}`))
    return "public, max-age=31536000, immutable";
  return "no-cache";
}

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      let file = path.resolve(root, "." + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep) && file !== root) {
        res.writeHead(403).end();
        return;
      }
      let body;
      try {
        body = await readFile(file);
      } catch {
        if (path.extname(file)) {
          res.writeHead(404).end("Not found");
          return;
        }
        file = path.join(root, "index.html");
        body = await readFile(file);
      }
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": cacheControl(file),
      });
      res.end(body);
    } catch {
      res.writeHead(500).end("Unable to serve application");
    }
  })
  .listen(Number(process.env.PORT) || 3000, "0.0.0.0");

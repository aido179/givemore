import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const node = process.execPath;
const env = { ...process.env, NODE_ENV: "development" };

const api = spawn(
  node,
  [
    "--env-file-if-exists=.env",
    "--env-file-if-exists=.env.local",
    "--experimental-strip-types",
    "server.mjs",
  ],
  {
    cwd: projectRoot,
    env: { ...env, PORT: "3000" },
    stdio: "inherit",
  },
);

const vite = spawn(
  node,
  [
    path.join(projectRoot, "node_modules/vite/bin/vite.js"),
    "--host",
    "0.0.0.0",
  ],
  { cwd: projectRoot, env, stdio: "inherit" },
);

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  api.kill("SIGTERM");
  vite.kill("SIGTERM");
  process.exitCode = code;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => shutdown());
}

api.on("error", (error) => {
  console.error("Could not start the local API server:", error.message);
  shutdown(1);
});
vite.on("error", (error) => {
  console.error("Could not start Vite:", error.message);
  shutdown(1);
});
api.on("exit", (code) => {
  if (!shuttingDown) shutdown(code || 0);
});
vite.on("exit", (code) => {
  if (!shuttingDown) shutdown(code || 0);
});

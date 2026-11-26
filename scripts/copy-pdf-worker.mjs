// Copies the pdf.js worker into /public so it can be served at a stable URL.
// Runs on predev/prebuild so the worker always matches the installed
// pdfjs-dist version (no stale, hand-copied binary drifting out of sync).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(
  root,
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
);
const dest = resolve(root, "public/pdf.worker.min.mjs");

mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log("copied pdf.js worker → public/pdf.worker.min.mjs");

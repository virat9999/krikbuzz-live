import { brotliCompressSync, gzipSync } from "node:zlib";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = "dist/web/";
const files = [
  "/",
  "/manifest.webmanifest",
  "/mark.svg",
  "/icon-192.png",
  "/icon-512.png",
  ...readdirSync(root + "assets")
    .filter((n) => /\.(js|css|woff2)$/.test(n))
    .map((n) => "/assets/" + n),
];
for (const path of files) {
  if (!/\.(js|css)$/.test(path)) continue;
  const file = root + path.slice(1);
  const bytes = readFileSync(file);
  writeFileSync(file + ".br", brotliCompressSync(bytes));
  writeFileSync(file + ".gz", gzipSync(bytes));
}
const body = readFileSync("scripts/worker.js", "utf8");
const hash = createHash("sha256").update(body);
for (const path of files)
  hash.update(
    readFileSync(root + (path === "/" ? "index.html" : path.slice(1))),
  );
writeFileSync(
  root + "sw.js",
  'const key="krik-shell-' +
    hash.digest("hex").slice(0, 16) +
    '",files=' +
    JSON.stringify(files) +
    ";\n" +
    body,
);

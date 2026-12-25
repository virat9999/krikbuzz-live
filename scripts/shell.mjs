import { brotliCompressSync, gzipSync } from "node:zlib";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = "dist/web/";
const config = JSON.parse(readFileSync("vercel.json", "utf8"));
if (config.outputDirectory !== "dist/web")
  throw Error("Only dist/web may be published");
// Reject unexpected public files before generating the offline cache.
const publicFiles = new Set([
  "index.html",
  "manifest.webmanifest",
  "mark.svg",
  "icon-192.png",
  "icon-512.png",
  "theme.js",
  "sw.js",
]);
for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (entry.isDirectory() && entry.name === "assets") continue;
  if (!entry.isFile() || !publicFiles.has(entry.name))
    throw Error("Unexpected public path: " + entry.name);
}
for (const entry of readdirSync(root + "assets", { withFileTypes: true })) {
  if (
    !entry.isFile() ||
    !/^(?:index-[\w-]{8,}\.(?:css|js)(?:\.br|\.gz)?|inter-latin-wght-normal-[\w-]{8,}\.woff2)$/.test(
      entry.name,
    )
  )
    throw Error("Unexpected public asset: " + entry.name);
}
const files = [
  "/",
  "/manifest.webmanifest",
  "/mark.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/theme.js",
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

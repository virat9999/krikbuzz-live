import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = "dist/web/";
const files = [
  "/",
  "/manifest.webmanifest",
  "/mark.svg",
  ...readdirSync(root + "assets")
    .filter((n) => /\.(js|css|woff2)$/.test(n))
    .map((n) => "/assets/" + n),
];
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

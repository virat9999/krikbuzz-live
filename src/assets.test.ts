import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createApp } from "./app.js";
import { localDatabase } from "./database.js";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("publication rejects the parent build directory and stray public files", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "krik-assets-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, "dist/web");
  mkdirSync(join(root, "assets"), { recursive: true });
  const check = (outputDirectory: string, reason: RegExp) => {
    writeFileSync(
      join(cwd, "vercel.json"),
      JSON.stringify({ outputDirectory }),
    );
    const run = spawnSync(process.execPath, [resolve("scripts/shell.mjs")], {
      cwd,
      encoding: "utf8",
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, reason);
  };
  check("dist", /Only dist\/web may be published/);
  writeFileSync(join(root, "assets/index-12345678.js.map"), "{}");
  check("dist/web", /Unexpected public asset/);
  writeFileSync(join(root, "server.js"), "");
  check("dist/web", /Unexpected public path: server.js/);
});
test("built bundles negotiate compressed representations without changing decoded bytes", async (t) => {
  const db = await localDatabase();
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port;
  const files = readdirSync("dist/web/assets").filter((x) =>
    /\.(js|css)$/.test(x),
  );
  assert(files.some((x) => x.endsWith(".js")));
  for (const name of files) {
    const original = readFileSync("dist/web/assets/" + name);
    for (const encoding of ["identity", "gzip", "br"]) {
      const response = await fetch(url + "/assets/" + name, {
        headers: { "Accept-Encoding": encoding },
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("vary") ?? "", /Accept-Encoding/i);
      assert.equal(
        response.headers.get("content-encoding"),
        encoding === "identity" ? null : encoding,
      );
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), original);
      if (encoding !== "identity")
        assert(Number(response.headers.get("content-length")) < 150000);
    }
  }
  assert.equal(
    (await fetch(url + "/api/health")).headers.get("content-encoding"),
    null,
  );
});

test("standalone shell precaches raster launcher icons and excludes API data", () => {
  const manifest = JSON.parse(
    readFileSync("dist/web/manifest.webmanifest", "utf8"),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  const sw = readFileSync("dist/web/sw.js", "utf8");
  const files = JSON.parse(sw.split("files=")[1]!.split(";")[0]!);
  assert(files.includes("/"));
  assert(!files.some((file: string) => file.startsWith("/api")));
  for (const size of [192, 512]) {
    const path = "/icon-" + size + ".png";
    assert(
      manifest.icons.some(
        (icon: { src: string; sizes: string }) =>
          icon.src === path && icon.sizes === size + "x" + size,
      ),
    );
    assert(files.includes(path));
    const bytes = readFileSync("dist/web" + path);
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
});

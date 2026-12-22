// Optional browser lab. Supply the directory of a separate puppeteer-core install.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
import { localDatabase } from "../dist/database.js";
import { liveServer } from "../dist/live.js";
const puppeteer = createRequire(resolve(process.argv[2], "package.json"))(
  "puppeteer-core",
);
delete process.env.OLLAMA_MODEL;
const db = await localDatabase();
const { server, stop } = liveServer(db);
server.listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: process.env.EDGE_PATH,
    headless: true,
    timeout: 20000,
    args: ["--disable-background-networking", "--disable-gpu"],
  });
  console.log(await browser.version());
  for (const [width, theme] of [
    [320, "dark"],
    [1440, "light"],
  ]) {
    const page = await browser.newPage();
    await page.setViewport({ width, height: 900 });
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: theme },
    ]);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForSelector('.sample[data-online="true"]');
    for (const name of ["Live", "Match", "Predict", "Chat", "Ask"]) {
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => {
        const el = document.activeElement;
        return [
          el.innerText.trim(),
          el.matches(":focus-visible"),
          getComputedStyle(el).outlineStyle,
        ];
      });
      assert.deepEqual(focus, [name, true, "solid"]);
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        (n) =>
          document.querySelector("nav [aria-current]")?.innerText.trim() === n,
        {},
        name,
      );
    }
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() =>
        document.activeElement.getAttribute("aria-label"),
      ),
      "Colour theme",
    );
    await page.keyboard.press("Tab");
    assert(await page.evaluate(() => !!document.activeElement.closest("main")));
    const audit = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      unnamed: [...document.querySelectorAll("button,select,input")].filter(
        (el) =>
          !el.innerText.trim() &&
          !el.getAttribute("aria-label") &&
          !el.labels?.length,
      ).length,
      moving: document.getAnimations().filter((a) => a.playState === "running")
        .length,
    }));
    assert.deepEqual(audit, { overflow: false, unnamed: 0, moving: 0 });
    await page.click("nav button");
    const ball = await page.waitForSelector(".balls button");
    const seq = await ball.evaluate((el) => Number(el.title.split("#")[1]));
    await ball.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      (n) =>
        document
          .querySelector(".back")
          ?.textContent.startsWith("Replay #" + n + " "),
      {},
      seq,
    );
    console.log(width, theme, audit, "replay", seq);
    await page.close();
  }
} finally {
  await browser?.close();
  stop();
  await db.close();
}

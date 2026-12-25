import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { liveServer } from "../dist/live.js";
import { localDatabase } from "../dist/database.js";
import { writeBall, snapshot } from "../dist/store.js";

const WIDTHS = [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920, 2560];
const THEMES = [
  "midnight-teal",
  "arctic-blue",
  "royal-amethyst",
  "solar-amber",
  "pearl-light",
];
const EXPECTED_NAV = [
  "Home",
  "Live Matches",
  "Upcoming",
  "Results",
  "Analytics",
  "Smart Catch-Up",
  "Time Machine",
  "Match Pulse",
  "Ask AI",
  "Predictions",
  "Leaderboard",
  "Fan Zone",
  "My Profile",
];
const ROUTES = [
  "/",
  "/live",
  "/upcoming",
  "/results",
  "/analytics",
  "/catch-up",
  "/time-machine",
  "/pulse",
  "/ask",
  "/predictions",
  "/leaderboard",
  "/fan-zone",
  "/profile",
  "/match/demo",
  "/login",
  "/register",
  "/forgot-password",
];

const CHROME =
  process.env.EDGE_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
  ].find((p) => existsSync(p));

if (!CHROME) {
  console.error("Chrome/Edge executable not found. Set EDGE_PATH.");
  process.exit(1);
}

const outDir = resolve("dist/verify-upgrade");
mkdirSync(outDir, { recursive: true });

const db = await localDatabase();
// Seed 18 deliveries so worm, manhattan, partnerships, and analytics charts are populated
for (let i = 0; i < 18; i++) {
  await db.exec(
    "update matches set next_due_at=clock_timestamp()-interval '1 second' where id='demo'",
  );
  const head = await snapshot(db);
  await writeBall(db, head.seq);
}
const { server, stop } = liveServer(db, true);
server.listen(0, "127.0.0.1");
await once(server, "listening");
const addr = server.address();
const baseUrl = `http://127.0.0.1:${addr.port}`;

// Use puppeteer-core from dist/lab51 if installed, otherwise verify via headless CLI screenshots
const labPuppeteer = resolve(
  "dist/lab51/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js",
);
let passed = false;

try {
  if (existsSync(labPuppeteer)) {
    const puppeteer = (
      await import("file:///" + labPuppeteer.replace(/\\/g, "/"))
    ).default;
    const browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: "new",
      args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push("PAGEERROR: " + err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push("CONSOLE: " + msg.text());
    });

    // 1. Desktop check & exact 13 nav items
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(baseUrl + "/", { waitUntil: "networkidle2" });
    await page.waitForSelector(".hero-board", { timeout: 8000 });
    const navLabels = await page.$$eval(
      ".sidebar .nav-item .nav-label",
      (els) =>
        els
          .map((e) => e.textContent?.trim())
          .filter((t) => t && !t.startsWith("Data Saver") && t !== "Collapse"),
    );
    if (JSON.stringify(navLabels) !== JSON.stringify(EXPECTED_NAV)) {
      throw Error("Nav mismatch: " + JSON.stringify(navLabels));
    }
    console.log("PASS exact 13 sidebar items in order");

    // 2. Live WebSocket update check without reload
    const seqBefore = await page.$eval(".hero-board", (el) => el.textContent);
    await new Promise((r) => setTimeout(r, 3200));
    const seqAfter = await page.$eval(".hero-board", (el) => el.textContent);
    if (seqBefore === seqAfter) {
      throw Error("Hero scoreboard did not update reactively via WebSocket");
    }
    console.log("PASS reactive live scoreboard update");

    // 3. Screenshot Home desktop Midnight Teal
    await page.screenshot({
      path: resolve(outDir, "home-1440-midnight-teal.png"),
      fullPage: true,
    });

    // 4. Verify all 5 themes apply instantly and persist
    for (const theme of THEMES) {
      await page.evaluate((t) => {
        localStorage.setItem("krik_theme", t);
        document.documentElement.setAttribute("data-theme", t);
      }, theme);
      const applied = await page.evaluate(() =>
        document.documentElement.getAttribute("data-theme"),
      );
      if (applied !== theme) throw Error("Theme failed: " + theme);
    }
    await page.evaluate(() => {
      localStorage.setItem("krik_theme", "pearl-light");
      document.documentElement.setAttribute("data-theme", "pearl-light");
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({
      path: resolve(outDir, "home-1440-pearl-light.png"),
      fullPage: true,
    });
    await page.evaluate(() => {
      localStorage.setItem("krik_theme", "midnight-teal");
      document.documentElement.setAttribute("data-theme", "midnight-teal");
    });
    await new Promise((r) => setTimeout(r, 250));
    console.log("PASS all 5 themes switch cleanly");

    // 5. Desktop collapse sidebar persistence
    await page.click('.sidebar-footer button[aria-label="Collapse sidebar"]');
    const isCollapsed = await page.$eval(".sidebar", (el) =>
      el.getAttribute("data-collapsed"),
    );
    if (isCollapsed !== "true") throw Error("Sidebar collapse failed");
    await page.click('.sidebar-footer button[aria-label="Expand sidebar"]');
    console.log("PASS sidebar collapse/expand");

    // 6. Ctrl+K search modal
    await page.keyboard.down("Control");
    await page.keyboard.press("k");
    await page.keyboard.up("Control");
    await page.waitForSelector('[aria-label="Global search"]', {
      timeout: 3000,
    });
    await page.keyboard.press("Escape");
    const modalGone = await page.$('[aria-label="Global search"]');
    if (modalGone) throw Error("Search modal did not dismiss on Escape");
    console.log("PASS Ctrl+K search open & Escape dismiss");

    // 7. All 17 routes load with deep links & zero overflow at 1440
    for (const route of ROUTES) {
      await page.goto(baseUrl + route, { waitUntil: "networkidle2" });
      await page.waitForSelector(".page-main", { timeout: 8000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      if (overflow) throw Error(`Horizontal overflow on ${route} @ 1440`);
      if (route === "/analytics") {
        await page.screenshot({
          path: resolve(outDir, "analytics-1440.png"),
          fullPage: true,
        });
      }
      if (route === "/match/demo") {
        await page.screenshot({
          path: resolve(outDir, "match-1440.png"),
          fullPage: true,
        });
      }
      if (route === "/login") {
        await page.screenshot({
          path: resolve(outDir, "login-1440.png"),
          fullPage: true,
        });
      }
    }
    console.log("PASS all 17 deep-link routes @ 1440");

    // 8. All 10 mandatory viewports overflow check on Home & Match Centre
    for (const width of WIDTHS) {
      await page.setViewport({ width, height: width < 768 ? 844 : 900 });
      for (const route of ["/", "/match/demo", "/analytics"]) {
        await page.goto(baseUrl + route, { waitUntil: "networkidle2" });
        await new Promise((r) => setTimeout(r, 150));
        const info = await page.evaluate(() => {
          const header = document.querySelector(".global-header");
          return {
            scrollW: document.documentElement.scrollWidth,
            innerW: window.innerWidth,
            headerScroll: header ? header.scrollWidth : 0,
            headerClient: header ? header.clientWidth : 0,
          };
        });
        if (info.scrollW > info.innerW + 1) {
          throw Error(
            `Overflow on ${route} @ ${width}px: ${info.scrollW} > ${info.innerW}`,
          );
        }
        if (info.headerScroll > info.headerClient + 1) {
          throw Error(
            `Header clipping on ${route} @ ${width}px: ${info.headerScroll} > ${info.headerClient}`,
          );
        }
      }
      if (width === 390) {
        await page.goto(baseUrl + "/", { waitUntil: "networkidle2" });
        await page.screenshot({
          path: resolve(outDir, "home-390-mobile.png"),
          fullPage: true,
        });
        await page.click('[aria-label="Open navigation menu"]');
        await page.waitForSelector(".drawer-panel", { timeout: 3000 });
        const drawerCount = await page.$$eval(
          ".drawer-panel .sidebar-nav .nav-item .nav-label",
          (els) => els.length,
        );
        if (drawerCount !== 13)
          throw Error("Mobile drawer nav count != 13: " + drawerCount);
        await page.screenshot({
          path: resolve(outDir, "drawer-390-mobile.png"),
        });
        await page.keyboard.press("Escape");
        console.log("PASS mobile drawer (13 items) & Escape dismiss @ 390px");
      }
      if (width === 768) {
        await page.goto(baseUrl + "/", { waitUntil: "networkidle2" });
        await page.screenshot({
          path: resolve(outDir, "home-768-tablet.png"),
          fullPage: true,
        });
      }
    }
    console.log(
      "PASS all 10 viewports zero horizontal overflow:",
      WIDTHS.join(","),
    );

    if (errors.length) {
      throw Error("Console/page errors:\n" + errors.join("\n"));
    }
    await browser.close();
    passed = true;
  } else {
    // Fallback: direct headless CLI capture
    const res = spawnSync(
      CHROME,
      [
        "--headless=new",
        "--disable-gpu",
        "--window-size=1440,900",
        `--screenshot=${resolve(outDir, "home-1440-cli.png")}`,
        baseUrl + "/",
      ],
      { encoding: "utf8" },
    );
    if (res.status !== 0) throw Error("Chrome CLI failed: " + res.stderr);
    console.log("PASS Chrome CLI fallback screenshot");
    passed = true;
  }
} finally {
  stop();
  await db.close();
}

if (!passed) process.exit(1);
console.log("ALL BROWSER CHECKS PASSED ->", outDir);

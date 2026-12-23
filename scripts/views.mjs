import { localDatabase } from "../dist/database.js";
import { liveServer } from "../dist/live.js";
import { writeBall } from "../dist/store.js";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

// Accelerate the normal simulator in a fresh in-memory database for chart coverage.
delete process.env.OLLAMA_MODEL;
const reading = process.argv.includes("--reading-fixture");
const db = await localDatabase();
for (let i = 0; i < 32; i++) {
  await db.exec("update matches set next_due_at=now() where id='demo'");
  assert(await writeBall(db, i));
}
if (reading)
  await db.exec(
    "insert into commentary(match_id,seq,line) select match_id,seq,'Fixture line for delivery '||seq from balls where match_id='demo'",
  );
const { server, stop } = liveServer(db);
server.listen(0, "127.0.0.1");
await once(server, "listening");
let index = 0;
const widths = [320, 360, 390, 430, 768, 1024, 1440, 1920];
const board = createServer((req, res) => {
  if (req.url === "/delay") {
    setTimeout(() => res.end(), reading ? 11500 : 8500);
    return;
  }
  if (req.url !== "/views") {
    server.emit("request", req, res);
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(`<style>body{margin:0;background:#677689}main{transform:scale(.4);transform-origin:top left;width:max-content}iframe{border:0;margin:4px}div{display:flex}</style>
<main>${["dark", "light"].map((theme) => "<div>" + widths.map((w) => '<iframe data-theme="' + theme + '" width="' + w + '" height="1050" src="/"></iframe>').join("") + "</div>").join("")}</main><img hidden src="/delay">
<script>
const pause=ms=>new Promise(ok=>setTimeout(ok,ms))
setTimeout(async()=>{
const frames=Array.from(document.querySelectorAll('iframe'))
for(const f of frames){
const d=f.contentDocument
const select=d.querySelector("select")
if(!select)continue
select.value=f.dataset.theme
select.dispatchEvent(new Event("change",{bubbles:true}))
d.querySelectorAll("nav button")[${index}].click()
}
await pause(500)
if(${index}===1)for(const f of frames){
 const d=f.contentDocument
 if(${reading}){
 const filter=d.querySelector(".side select")
 filter.value="All";filter.dispatchEvent(new Event("change",{bubbles:true}))
 }else d.querySelector(".jump")?.click()
}
if(${index}===4)for(const f of frames)f.contentDocument.querySelector(".suggestion")?.click()
// Sixteen first questions leave four follow-ups in the shared 20-question window.
const followUp=f=>[320,1440].includes(Number(f.width))
if(${reading}){
 await pause(650)
 for(const f of frames){
 const d=f.contentDocument
 if(${index}===4){if(followUp(f))d.querySelectorAll(".suggestion")[2].click()}
 else d.querySelector(".timeline").scrollTop=300
 }
 await pause(700)
 for(const f of frames){
 const previous=f.contentDocument.querySelector(".previous")
 if(previous)previous.open=true
 }
}
await pause(1400)
window.scrollTo(0,0)
const errors=frames.filter(f=>{
const d=f.contentDocument
const matchView=${index}===0||${index}===1
if(matchView?!d.querySelector("main > .score")||!d.querySelector(".playFeed .latestPlay"):!d.querySelector(".compact")||d.querySelector(".playFeed"))return true
if([...d.querySelectorAll(".tableWrap")].some(t=>t.scrollWidth>t.clientWidth))return true
if(${reading}&&${index}===4){
 const questions=[...d.querySelectorAll(".answer b")].map(b=>b.textContent)
 if(questions.join("|")!==(followUp(f)?"Wickets|Top scorer":"Top scorer"))return true
}
if(${reading}&&${index}===1){
 const lines=[...d.querySelectorAll(".deliveryLine")]
 if(lines.length!==32||lines.some(line=>!line.parentElement.textContent.startsWith("#"+line.textContent.split(" ").at(-1)+" ")))return true
}
return d.querySelector(".sample")?.textContent!=="Connected"||d.documentElement.scrollWidth>d.documentElement.clientWidth||d.querySelector(".shell")?.dataset.theme!==f.dataset.theme||!d.querySelectorAll("nav button")[${index}]?.hasAttribute("aria-current")||(${index}===1&&d.querySelectorAll("table").length!==2)
}).map(f=>f.width+f.dataset.theme)
document.title=JSON.stringify(errors)
},4300)</script>`);
});
board.on("upgrade", (...args) => server.emit("upgrade", ...args));
board.listen(0, "127.0.0.1");
await once(board, "listening");
try {
  for (const name of ["Live", "Match", "Predict", "Chat", "Ask"]) {
    if (
      (reading && !["Match", "Ask"].includes(name)) ||
      (process.argv.includes("--scorecard") && name !== "Match")
    ) {
      index++;
      continue;
    }
    const { stdout } = await promisify(execFile)(
      process.env.EDGE_PATH ??
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      [
        "--headless",
        "--disable-gpu",
        "--no-first-run",
        "--disable-background-networking",
        "--user-data-dir=" + mkdtempSync(join(tmpdir(), "krik-views-")),
        "--window-size=2760,920",
        "--screenshot=" +
          resolve("dist", name + (reading ? "-reading-fixture" : "") + ".png"),
        "--dump-dom",
        "http://127.0.0.1:" + board.address().port + "/views",
      ],
      { windowsHide: true, timeout: 35000 },
    );
    const result = stdout.match(/<title>(.*?)<\/title>/)?.[1];
    console.log(name, result);
    if (result !== "[]") process.exitCode = 1;
    index++;
  }
} finally {
  board.close();
  stop();
  await db.close();
}

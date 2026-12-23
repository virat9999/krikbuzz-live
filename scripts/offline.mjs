import { localDatabase } from "../dist/database.js";
import { liveServer } from "../dist/live.js";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { snapshot, writeBall } from "../dist/store.js";
const rewind = process.argv.includes("--rewind-fixture");
let seedFuture = rewind;
const history = process.argv.includes("--history-fixture");
const voice = process.argv.includes("--voice-fixture");
const access = process.argv.includes("--access");
const outage = process.argv.includes("--outage");
let connection,
  blocked = 0,
  startSeq,
  endSeq,
  elapsed;
const recovery = outage || process.argv.includes("--recover");
const fixture = process.argv.includes("--chat-fixture");
const fan = fixture || process.argv.includes("--fan");
delete process.env.OLLAMA_MODEL;
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.PUSH_STORAGE_HEX;
if (fixture) {
  // Isolated browser fixture. The temporary database and test process never contact a provider.
  process.env.KRIK_LOCAL_AI = "1";
  process.env.OLLAMA_MODEL = "fixture";
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/api/show"))
      return Response.json({ details: { format: "gguf" } });
    if (String(url).endsWith("/api/chat"))
      return Response.json({
        done: true,
        message: { role: "assistant", content: '{"decision":"approve"}' },
      });
    throw Error("Unexpected test request");
  };
}
const profile = mkdtempSync(join(tmpdir(), "krik-edge-"));
const db = await localDatabase();
async function insertHistory(n) {
  await db.query(
    "insert into chat_messages(match_id,game,author,body) select 'demo',1,u.id,'Fixture message '||g from users u cross join generate_series(1,$1::int) g",
    [n],
  );
}
if (history) {
  await db.exec(
    "insert into users(email,display_name,password_hash) values('fixture@example.org','Fixture','$argon2id$fixture')",
  );
  await insertHistory(60);
}
// Freeze the restore target so a tick between DOM capture and Edge exit
// cannot change IndexedDB. The separate outage test keeps the writer live.
const restoreSeq = 7;
if (rewind) {
  for (let seq = 0; seq < restoreSeq - 1; seq++) {
    await db.exec("update matches set next_due_at=now() where id='demo'");
    assert(await writeBall(db, seq));
  }
}
const { server, stop } = liveServer(db, !rewind);
server.listen(0, "127.0.0.1");
await once(server, "listening");
let online = true;
// A test proxy serves only the test frame and its delayed load marker during outage.
const probe = createServer(async (req, res) => {
  if (outage && req.url === "/cut" && connection && startSeq === undefined) {
    online = false;
    connection.destroy();
    const start = performance.now();
    startSeq = (await snapshot(db)).seq;
    setTimeout(async () => {
      endSeq = (await snapshot(db)).seq;
      elapsed = performance.now() - start;
      online = true;
    }, 30100);
    res.end();
    return;
  }
  if (outage && req.url === "/truth") {
    res.end(JSON.stringify(await snapshot(db)));
    return;
  }
  if (history && req.url === "/new-chat") {
    await insertHistory(1);
    res.end();
    return;
  }
  if (rewind && seedFuture && req.url === "/probe") {
    res.setHeader("Content-Type", "text/html");
    res.end(`<iframe src="/"></iframe><img hidden src="/delay"><script>
setTimeout(()=>{
 const open=indexedDB.open("krikbuzz");
 open.onsuccess=()=>{
 const tx=open.result.transaction("snapshots","readwrite"),table=tx.objectStore("snapshots"),request=table.get("demo")
 request.onsuccess=()=>{
 if(!request.result)return;
 table.put({...request.result,seq:9999999},"demo");
 tx.oncomplete=()=>document.title=JSON.stringify({seeded:true})
 }
 }
},3700)</script>`);
    return;
  }
  if (req.url === "/probe") {
    res.setHeader("Content-Type", "text/html");
    if (history) {
      res.end(`<body style="margin:0"><iframe width="1280" height="900" src="/"></iframe><img hidden src="/delay"><script>
setTimeout(async()=>{
 const frame=document.querySelector("iframe"),doc=frame.contentDocument;
 const pause=ms=>new Promise(ok=>setTimeout(ok,ms))
 const click=t=>[...doc.querySelectorAll("button")].find(b=>b.textContent.startsWith(t)).click()
 click("Chat");await pause(650);
 const box=doc.querySelector(".messages")
 box.scrollTop=100;await pause(200)
 const top=()=>doc.getElementById("chat-13").getBoundingClientRect().top-box.getBoundingClientRect().top
 const initial=top()
 click("Load older");await pause(600)
 const stable=Math.abs(top()-initial)<2&&box.children.length===60
 await fetch("/new-chat");await pause(950)
 const paused=!doc.getElementById("chat-61")&&Math.abs(top()-initial)<2
 frame.width=360;await pause(200);click("Return to latest chat");await pause(500)
 document.title=JSON.stringify({stable,paused,latest:!!doc.getElementById("chat-61")&&box.scrollHeight-box.clientHeight-box.scrollTop<=4,fits:doc.documentElement.scrollWidth<=360})
},2400)</script>`);
      return;
    }
    if (voice) {
      res.end(`<body style="margin:0"><iframe width="1280" height="900" src="/"></iframe><img hidden src="/delay"><script>
setTimeout(async()=>{
 const frame=document.querySelector("iframe"),w=frame.contentWindow,doc=w.document;
 const pause=()=>new Promise(ok=>setTimeout(ok,130))
 const button=t=>[...doc.querySelectorAll("button")].find(b=>b.textContent.startsWith(t))
 let session,starts=0;
 class Speech{
  constructor(){session=this}
  start(){starts++}
  abort(){}
  result(){this.onresult({results:[[{transcript:"Sixes"}]]})}
 }
 Object.defineProperty(w,"SpeechRecognition",{value:Speech,configurable:true})
 button("Ask").click();await pause()
 const field=doc.querySelector(".side input")
 const gesture=starts===0
 button("Use microphone").click();await pause()
 session.onerror({error:"not-allowed"});session.onend();await pause()
 const denied=doc.body.innerText.includes("Microphone denied")
 button("Use microphone").click();await pause()
 const old=session;button("Stop listening").click();await pause()
 old.result();old.onend();await pause()
 const cancelled=field.value===""
 frame.width=360;button("Use microphone").click();await pause()
 session.result();session.onend();await pause()
 const transcript=field.value==="Sixes"
 Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,"value").set.call(field,"Wickets")
 field.dispatchEvent(new w.Event("input",{bubbles:true}));await pause()
 field.form.requestSubmit();await new Promise(ok=>setTimeout(ok,600))
 const editable=doc.body.innerText.includes("Wickets:")
 button("Use microphone").click();await pause();
 Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,"value").set.call(field,"Chase");field.dispatchEvent(new w.Event("input",{bubbles:true}));await pause();session.result();await pause();const typed=field.value==="Chase"
 Object.defineProperty(w,"SpeechRecognition",{value:undefined})
 Object.defineProperty(w,"webkitSpeechRecognition",{value:undefined,configurable:true})
 button("Live").click();await pause();button("Ask").click();await pause()
 document.title=JSON.stringify({gesture,denied,cancelled,transcript,editable,typed,unsupported:doc.body.innerText.includes("Voice unavailable")&&!!doc.querySelector(".side input"),fits:doc.documentElement.scrollWidth<=360})
},2400)</script>`);
      return;
    }
    if (access) {
      res.end(`<body style="margin:0"><iframe width="1280" height="900" src="/"></iframe><img hidden src="/delay"><script>
setTimeout(async()=>{
 const frame=document.querySelector("iframe"),doc=frame.contentDocument
 const pause=ms=>new Promise(ok=>setTimeout(ok,ms))
 const button=text=>Array.from(doc.querySelectorAll("button")).find(b=>b.textContent.startsWith(text))
 const trigger=button("Diagnostics");trigger.click();await pause(150)
 const child=button("Disconnect this tab");child.focus()
 child.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))
 await pause(100)
 const returned=doc.activeElement===trigger&&trigger.getAttribute("aria-expanded")==="false"
 const saver=button("Data Saver");saver.click();await pause(100)
 const saved=saver.getAttribute("aria-pressed")==="true"
 const select=doc.querySelector("select")
 saver.click();await pause(100);let checks=0;const failures=[]
 for(const theme of ["light","dark"]){
 select.value=theme;select.dispatchEvent(new Event("change",{bubbles:true}));await pause(100)
 for(const width of [320,360,390,430,768,1024,1440,1920]){
 frame.width=width;await pause(100)
 for(const tab of doc.querySelectorAll("nav button")){
 tab.click();await pause(65);checks++
 if(doc.documentElement.scrollWidth>doc.documentElement.clientWidth||doc.querySelector(".shell").dataset.theme!==theme||tab.getAttribute("aria-current")!=="page")failures.push([theme,width,tab.innerText])
 }
 }
 }
 frame.width=390;button("Match").click();await pause(150)
 const choice=doc.querySelector(".timeline button")
 if(choice){
 const id=choice.textContent.match(/#([0-9]+)/)?.[1]
 choice.click();await pause(500)
 const replay=doc.querySelector(".back")
 if(!replay?.textContent.startsWith("Replay #"+id+" "))failures.push("select replay")
 await pause(3000)
 if(!/[1-9][0-9]* newer/.test(replay?.textContent??"")||!replay.textContent.startsWith("Replay #"+id+" "))failures.push("live cursor during replay")
 replay?.click();await pause(200)
 if(doc.querySelector(".back"))failures.push("return to live")
 }else failures.push("missing delivery")
 button("Ask").click();await pause(200)
 button("Top scorer").click();await pause(600)
 const pinned=doc.querySelector(".answer")?.textContent
 button("Wickets").click();await pause(600)
 if(!pinned||doc.querySelector(".previous .answer")?.textContent!==pinned||!doc.querySelector(".answer")?.textContent.includes("Wickets"))failures.push("question history")
 document.title=JSON.stringify({returned,saved,checks,failures})
},2500)</script>`);
      return;
    }
    if (recovery) {
      res.end(`<body style="margin:0"><iframe width="1280" height="900" src="/"></iframe><img hidden src="/delay"><script>
setTimeout(async()=>{
const frame=document.querySelector("iframe"),doc=frame.contentDocument
const pause=ms=>new Promise(ok=>setTimeout(ok,ms))
const click=text=>Array.from(doc.querySelectorAll("button")).find(b=>b.textContent.startsWith(text)).click()
click("Diagnostics");await pause(250)
const first=doc.body.innerText.includes("While you were away")
let exact=false;
if(${outage}){
 await fetch("/cut");await pause(31000);
 for(let i=0;i<100;i++){
 const truth=await (await fetch("/truth")).json();
 const body=doc.body.innerText;
 if(body.includes("Connected")&&body.includes("Gaps 0")&&Number(body.match(/Last contiguous sequence ([0-9]+)/)?.[1])===truth.seq&&body.includes(" ms")){exact=true;break}
 await pause(200)
 }
}else{click("Disconnect this tab");await pause(8800)}
const wide=doc.documentElement.scrollWidth<=doc.documentElement.clientWidth
frame.width=360;await pause(300)
const body=doc.body.innerText
document.title=JSON.stringify({exact,fits:wide&&doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,first,connected:body.includes("Connected"),card:body.includes("While you were away"),recovered:Number(body.match(/Recovered ([0-9]+)/)?.[1]),rtt:body.includes(" ms")})
},3400)</script>`);
      return;
    }
    if (fan) {
      res.end(`<body style="margin:0"><iframe width="1280" height="900" src="/"></iframe><img hidden src="/delay"><script>
setTimeout(async()=>{
const frame=document.querySelector("iframe"),doc=frame.contentDocument
const pause=ms=>new Promise(r=>setTimeout(r,ms))
const click=text=>Array.from(doc.querySelectorAll("button")).find(b=>b.textContent.startsWith(text)).click()
const permission=frame.contentWindow.Notification?.permission;click("Predict");await pause(200);click("Sign in to predict");await pause(200);click("Register");await pause(200)
for(const [key,v] of Object.entries({name:"Fan",email:"fan@example.org",password:crypto.randomUUID()}))doc.querySelector("input[name="+key+"]").value=v
click("Create account");await pause(2000);click("0-5");await pause(700)
const initial=frame.contentWindow.performance.getEntriesByType("resource").filter(r=>/leaderboard|predictions\\/me/.test(r.name)).length;
frame.contentWindow.dispatchEvent(new frame.contentWindow.CustomEvent("match-update",{detail:{type:"chat"}}));await pause(250)
const quiet=initial>0&&initial===frame.contentWindow.performance.getEntriesByType("resource").filter(r=>/leaderboard|predictions\\/me/.test(r.name)).length
const pending=doc.body.innerText.includes("Pending"),form=doc.body.innerText.includes("Your form");let linked=false;if(${fixture}){click("Chat");await pause(500);click("Attach delivery");const inp=doc.querySelector("input");Object.getOwnPropertyDescriptor(frame.contentWindow.HTMLInputElement.prototype,"value").set.call(inp,"Browser fixture");inp.dispatchEvent(new frame.contentWindow.Event("input",{bubbles:true}));await pause(100);click("Send");await pause(1000);linked=doc.body.innerText.includes("Browser fixture")&&doc.body.innerText.includes("Replay #")}const fits=doc.documentElement.scrollWidth<=doc.documentElement.clientWidth
frame.width=360;await pause(300)
document.title=JSON.stringify({fits:fits&&doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,alerts:doc.body.innerText.includes("Wicket alerts")&&permission===frame.contentWindow.Notification?.permission,quiet,pending,form,linked})
},1800)</script>`);
      return;
    }
    res.end(
      `<body style="margin:0"><iframe width="${online ? 1280 : 360}" height="900" src="/"></iframe><img hidden src="/delay"><script>let timeline=false;setTimeout(()=>document.querySelector("iframe").contentDocument.querySelectorAll("nav button")[1]?.click(),950);setTimeout(()=>{let doc=document.querySelector("iframe").contentDocument;timeline=doc.body.innerText.includes("Innings timeline")&&doc.documentElement.scrollWidth<=doc.documentElement.clientWidth;doc.querySelectorAll("nav button")[3]?.click()},1550);setTimeout(async()=>{const doc=document.querySelector("iframe").contentDocument;const cache=await caches.open((await caches.keys())[0]);const cursor=await new Promise(ok=>{const open=indexedDB.open("krikbuzz");open.onsuccess=()=>{const r=open.result.transaction("snapshots").objectStore("snapshots").get("demo");r.onsuccess=()=>ok(r.result?.seq)}});const chat=doc.body.innerText.includes("Posting is paused");doc.querySelector("nav button")?.click();await new Promise(ok=>setTimeout(ok,75));document.title=JSON.stringify({cursor,timeline,fits:doc.documentElement.scrollWidth<=doc.documentElement.clientWidth,chat,score:doc.querySelector(".score strong")?.textContent,overs:doc.querySelector(".score strong + span")?.textContent,savedLabel:doc.body.innerText.includes("Last known score"),status:doc.querySelector(".sample")?.textContent,api:(await cache.keys()).some(r=>r.url.includes("/api/"))})},${online ? 6100 : 2200})</script>`,
    );
    return;
  }
  if (req.url === "/delay") {
    setTimeout(
      () => res.end(),
      outage
        ? 57000
        : recovery
          ? 14000
          : fixture
            ? 10000
            : online
              ? access || voice || history
                ? access
                  ? 23500
                  : 15000
                : 6700
              : 2700,
    );
    return;
  }
  if (!online) {
    blocked++;
    res.writeHead(503);
    res.end();
    return;
  }
  server.emit("request", req, res);
});
probe.on("upgrade", (...args) => {
  connection = args[1];
  if (online) server.emit("upgrade", ...args);
  else args[1].destroy();
});
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
async function launch() {
  const { stdout } = await promisify(execFile)(
    process.env.EDGE_PATH ??
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    [
      "--headless",
      "--disable-gpu",
      "--disable-background-networking",
      "--no-first-run",
      "--user-data-dir=" + profile,
      access ? "--window-size=1960,960" : "--window-size=1320,960",
      "--dump-dom",
      "--screenshot=" +
        join(process.cwd(), "dist") +
        "/" +
        (recovery
          ? "recovery"
          : fixture
            ? "chat-fixture"
            : fan
              ? "fan"
              : online
                ? "online"
                : "offline") +
        ".png",
      "http://127.0.0.1:" + probe.address().port + "/probe",
    ],
    // The outage page waits 57s. Allow a cold Edge profile to start and exit.
    { windowsHide: true, timeout: outage ? 90000 : 35000 },
  );
  const data = JSON.parse(
    stdout.match(/<title>(.*?)<\/title>/s)[1].replaceAll("&quot;", '"'),
  );
  console.log(data);
  if (seedFuture) {
    assert(data.seeded);
    return data;
  }
  if (outage) {
    console.log({ blocked, startSeq, endSeq, elapsed });
    assert(
      data.exact &&
        blocked > 0 &&
        elapsed >= 30000 &&
        endSeq - startSeq >= 10 &&
        data.recovered >= endSeq - startSeq,
    );
  }
  if (history) {
    assert(data.stable && data.paused && data.latest && data.fits);
    return data;
  }
  if (access) {
    assert(
      data.returned &&
        data.saved &&
        data.checks === 80 &&
        !data.failures.length,
    );
    return data;
  }
  if (voice) {
    assert(
      Object.keys(data).length === 8 && Object.values(data).every(Boolean),
    );
    return data;
  }
  assert(data.fits);
  if (recovery) {
    assert(
      !data.first &&
        data.connected &&
        data.card &&
        data.recovered >= 2 &&
        data.rtt,
    );
  } else if (fan) {
    assert(data.quiet && data.pending && data.form && data.alerts);
    if (fixture) assert(data.linked);
  } else assert(data.chat && data.timeline);
  return data;
}
try {
  if (history || voice || access || fan || recovery) await launch();
  else {
    if (seedFuture) {
      await launch();
      seedFuture = false;
      // The browser confirms synchronization on a contiguous socket delivery.
      await db.exec("update matches set next_due_at=now() where id='demo'");
      server.once("upgrade", async () => {
        assert(await writeBall(db, restoreSeq - 1));
      });
    }
    const a = await launch();
    if (rewind) assert.equal(a.cursor, restoreSeq);
    assert.equal(a.status, "Connected");
    assert(a.score);
    assert(!a.overs.startsWith("0.0 "));
    assert.equal(a.api, false);
    online = false;
    const b = await launch();
    assert.match(b.status, /Offline/);
    assert.equal(b.savedLabel, true);
    assert.equal(b.cursor, a.cursor);
    assert.equal(b.score, a.score);
    assert.equal(b.overs, a.overs);
    assert.equal(b.api, false);
  }
} finally {
  probe.close();
  stop();
  await db.close();
}

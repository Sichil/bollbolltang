// 交互探针：验证拖拽瞄准、移动、蓄力发射、重开在真实浏览器里可用。
import { spawn } from 'node:child_process';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4178/bollbolltang/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9800 + Math.floor(Math.random() * 150);
const userDir = path.join(process.env.TEMP || '/tmp', `boll-probe-${port}`);

const chrome = spawn(
  CHROME,
  ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${userDir}`, '--window-size=1280,720', `--remote-debugging-port=${port}`, 'about:blank'],
  { stdio: 'ignore' },
);

async function findTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch {
      /* wait */
    }
    await sleep(250);
  }
  throw new Error('no target');
}

const page = await findTarget();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result?.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}?debug=1&seed=20240608` });

// 等首屏就绪（线上首次访问可能比本地慢）
for (let i = 0; i < 40; i++) {
  const ready = await evaluate(`!!document.querySelector('#start-btn')`);
  if (ready) break;
  await sleep(250);
}

const results = {};

// 0) 选第三个角色再开始，确认选择生效
await evaluate(`document.querySelectorAll('[data-char]')[2].click()`);
await sleep(200);
results.pickedCard = await evaluate(`document.querySelector('.char-card.is-selected')?.dataset.char`);
await evaluate(`document.querySelector('#start-btn').click()`);
await sleep(1000);
results.matchChars = await evaluate(
  `(() => { const s = window.__boll.match.state; return { player: s.playerChar, ai: s.aiChar }; })()`,
);

// 1) 拖拽瞄准
results.beforeDrag = await evaluate(`window.__boll.match.state.player.angleDeg`);
await evaluate(`(() => {
  const c = document.querySelector('#game');
  const opts = { bubbles: true, pointerId: 2, pointerType: 'mouse', button: 0, clientX: 400, clientY: 350 };
  c.dispatchEvent(new PointerEvent('pointerdown', opts));
  c.dispatchEvent(new PointerEvent('pointermove', opts));
  c.dispatchEvent(new PointerEvent('pointerup', opts));
})()`);
await sleep(200);
results.afterDrag = await evaluate(`window.__boll.match.state.player.angleDeg`);

// 2) 按住右移
results.beforeMove = await evaluate(`window.__boll.match.state.player.x`);
await evaluate(`document.querySelector('[data-act="right"]').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:3, pointerType:'mouse', button:0}))`);
await sleep(600);
await evaluate(`document.querySelector('[data-act="right"]').dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:3, pointerType:'mouse', button:0}))`);
await sleep(200);
results.afterMove = await evaluate(`window.__boll.match.state.player.x`);
results.moveBudgetLeft = await evaluate(`Math.round(window.__boll.match.state.moveLeftMs)`);

// 3) 蓄力发射
await evaluate(`document.querySelector('[data-act="fire"]').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:4, pointerType:'mouse', button:0}))`);
await sleep(500);
results.powerWhileCharging = await evaluate(`Math.round(window.__boll.match.state.player.power)`);
results.phaseCharging = await evaluate(`window.__boll.match.state.phase`);
await evaluate(`document.querySelector('[data-act="fire"]').dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:4, pointerType:'mouse', button:0}))`);
await sleep(150);
results.phaseAfterFire = await evaluate(`window.__boll.match.state.phase`);
results.shots = await evaluate(`window.__boll.match.state.shots`);

// 4) 重开
await sleep(1200);
await evaluate(`document.querySelector('[data-act="restart"]').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:5, pointerType:'mouse', button:0}))`);
await sleep(400);
results.afterRestart = await evaluate(`(() => { const s = window.__boll.match.state; return { phase: s.phase, shots: s.shots, hp: [s.player.hp, s.ai.hp], round: s.round }; })()`);

// 5) 竖屏尺寸下的布局是否溢出
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await sleep(600);
results.mobileLayout = await evaluate(`(() => {
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom), right: Math.round(b.right) }; };
  return { w: innerWidth, h: innerHeight, fire: r('[data-act="fire"]'), hudBottom: r('.hud-bottom'), wind: r('.wind-badge'), overflowX: document.documentElement.scrollWidth > innerWidth };
})()`);

console.log(JSON.stringify(results, null, 2));
ws.close();
chrome.kill();

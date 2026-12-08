// 开发期视觉验证脚本：用 Chrome DevTools Protocol 打开页面、点击开始、开一炮、截图。
// 只用于本地检查，不参与构建。
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4178/bollbolltang/';
const OUT = path.resolve('shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await mkdir(OUT, { recursive: true });

const port = 9400 + Math.floor(Math.random() * 300);
const userDir = path.join(process.env.TEMP || '/tmp', `boll-cdp-${port}`);
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--mute-audio',
    `--user-data-dir=${userDir}`,
    '--window-size=1280,720',
    `--remote-debugging-port=${port}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const errors = [];

async function targets() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch {
      // 还没起来
    }
    await sleep(250);
  }
  throw new Error('Chrome 调试端口未就绪');
}

const page = await targets();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(`exception: ${msg.params.exceptionDetails.text} ${msg.params.exceptionDetails.exception?.description ?? ''}`);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    errors.push(`log: ${msg.params.entry.text}`);
  }
};

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  return res.result?.value;
};

async function shot(name) {
  const res = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(OUT, name), Buffer.from(res.data, 'base64'));
  console.log('saved', name);
}

/** HUD 的按钮监听的是 pointerdown/pointerup，用真实指针事件触发。 */
async function pointerDown(selector) {
  await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0 }));
    return true;
  })()`);
}

async function pointerUp(selector) {
  await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (el) el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0 }));
  })()`);
}

async function tap(selector) {
  await pointerDown(selector);
  await sleep(80);
  await pointerUp(selector);
  await sleep(60);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');

async function desktop() {
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: `${BASE}?debug=1&seed=20240608` });
  await sleep(1500);
  await shot('01-start.png');

  await evaluate(`document.querySelector('#start-btn').click()`);
  await sleep(1000);
  await shot('02-game.png');

  await evaluate(`(() => { const m = window.__boll.match; m.setAngle(42); m.startCharge(); return m.state.player.angleDeg; })()`);
  await sleep(750);
  await evaluate(`window.__boll.match.releaseCharge()`);
  await sleep(620);
  await shot('03-flight.png');
  await sleep(1400);
  await shot('04-impact.png');
  await sleep(2600);
  await shot('05-ai-turn.png');

  await evaluate(`document.querySelector('[data-act="pause"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0 }))`);
  await sleep(500);
  await shot('09-pause.png');
  await evaluate(`document.querySelector('#resume-btn').click()`);
  await sleep(400);

  // 直接把对手血量清零，触发结算界面
  await evaluate(`(() => { const m = window.__boll.match; m.state.ai.hp = 0; if (m.state.phase !== 'aiming') { m.state.phase = 'aiming'; m.state.turn = 'player'; } m.fire('player', 55, 60); return m.state.phase; })()`);
  await sleep(6500);
  await shot('10-result.png');
}

async function landscape() {
  await send('Emulation.setDeviceMetricsOverride', {
    width: 844,
    height: 390,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send('Page.navigate', { url: `${BASE}?debug=1&seed=4242` });
  await sleep(1400);
  await evaluate(`document.querySelector('#start-btn').click()`);
  await sleep(1000);
  await shot('11-landscape.png');
}

async function mobile() {
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: `${BASE}?debug=1&seed=777` });
  await sleep(1500);
  await shot('06-mobile-start.png');
  await evaluate(`document.querySelector('#start-btn').click()`);
  await sleep(1200);
  await shot('07-mobile-game.png');
  await evaluate(`(() => { const m = window.__boll.match; m.setAngle(55); m.startCharge(); })()`);
  await sleep(700);
  await evaluate(`window.__boll.match.releaseCharge()`);
  await sleep(700);
  await shot('08-mobile-flight.png');
}

async function clean() {
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: `${BASE}?seed=20240608` });
  await sleep(1500);
  await shot('12-clean-start.png');

  await evaluate(`document.querySelector('#start-btn').click()`);
  await sleep(1100);
  await shot('13-clean-game.png');

  for (let i = 0; i < 4; i++) await tap('[data-act="angleUp"]');
  await sleep(250);
  await pointerDown('[data-act="fire"]');
  await sleep(900);
  await shot('14-clean-charging.png');
  await pointerUp('[data-act="fire"]');
  await sleep(700);
  await shot('15-clean-flight.png');
  await sleep(1300);
  await shot('16-clean-impact.png');
}

try {
  await desktop();
  await mobile();
  await landscape();
  await clean();
} finally {
  if (errors.length) {
    console.log('--- page errors ---');
    for (const e of errors) console.log(e);
  } else {
    console.log('no page errors');
  }
  ws.close();
  chrome.kill();
}

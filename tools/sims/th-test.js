const { spawn } = require('child_process'); const WS = require('../../node_modules/ws');
const E = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const br = spawn(E, ['--headless=new', '--disable-gpu', '--remote-debugging-port=9333', '--user-data-dir=' + process.env.TEMP + '/pe-cdp-' + Date.now(), '--window-size=1600,900', 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let tabs; for (let i = 0; i < 40; i++) { try { tabs = await (await fetch('http://127.0.0.1:9333/json')).json(); if (tabs.find((t) => t.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WS(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
  let id = 0; const pend = {}; const errs = [];
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.id && pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params.exceptionDetails).slice(0, 600)); });
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await cmd('Runtime.evaluate', { expression: x, returnByValue: true }); if (r.exceptionDetails) { errs.push('eval ' + (r.exceptionDetails.exception?.description || '')); return null; } return r.result.value; };
  const shot = async (n) => { const r = await cmd('Page.captureScreenshot', { format: 'png' }); require('fs').writeFileSync(__dirname + '/' + n, Buffer.from(r.data, 'base64')); };
  await cmd('Runtime.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  const go = async (u) => { await cmd('Page.navigate', { url: 'http://127.0.0.1:3101' + u }); await sleep(2500); };
  const cont = async () => { for (let i = 0; i < 30; i++) { if (await ev('!!splash')) { await sleep(1300); await ev(`$('ksGo').click()`); await sleep(400); return true; } await sleep(250); } return false; };
  await go('/test'); console.log('cards', await ev(`[...document.querySelectorAll('.card')].map(a=>a.dataset.k).join(',')`));
  await go('/?test=throne-enter&cls=gunner');
  await sleep(1500); await shot('th-vest.png');
  console.log('enter', await ev(`JSON.stringify({kind:level&&level.kind, br:level&&level.braziers&&level.braziers.length, thr:level&&level.throne, splash:!!splash})`));
  console.log(' greet splash', await cont());
  await go('/?test=throne-duel&cls=gunner');
  await sleep(2500); console.log(' duel splash', await cont()); await sleep(3000); await shot('th-p1.png'); await sleep(3000); await shot('th-p1b.png');
  await go('/?test=throne-phase2&cls=archer');
  await sleep(2500); await cont(); await sleep(5000); await shot('th-p2.png'); await sleep(2500); await shot('th-p2b.png');
  await go('/?test=throne-phase3&cls=ninja');
  await sleep(2500); await cont(); for (let i = 0; i < 8; i++) { await sleep(1500); await shot('th-p3-' + i + '.png'); }
  console.log('eclipse', await ev('eclipseT'));
  await go('/?test=knight-death&cls=gunner');
  await sleep(2500); await cont(); let d = false; for (let i = 0; i < 40 && !d; i++) { await sleep(250); d = await ev(`!!splash && splash.kind==='dead'`); }
  console.log(' death splash', d); await cont(); await sleep(2500); await shot('th-dead.png');
  console.log(' exit', await ev(`JSON.stringify(lastSnap && lastSnap.gs)`));
  console.log('errors', errs.length, errs.slice(0, 3));
  br.kill(); process.exit(0);
})().catch((e) => { console.error(e); br.kill(); process.exit(1); });

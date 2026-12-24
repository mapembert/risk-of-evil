const { spawn } = require('child_process'); const WS = require('../../node_modules/ws'); const fs = require('fs');
const OUT = __dirname + '/../../docs/art/';
const E = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const br = spawn(E, ['--headless=new', '--disable-gpu', '--remote-debugging-port=9333', '--user-data-dir=' + process.env.TEMP + '/pe-cdp-' + Date.now(), 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let tabs; for (let i = 0; i < 40; i++) { try { tabs = await (await fetch('http://127.0.0.1:9333/json')).json(); if (tabs.find((t) => t.type === 'page')) break; } catch (e) {} await sleep(250); }
  const ws = new WS(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.on('open', r));
  let id = 0; const pend = {};
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.id && pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } });
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await cmd('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.value; };
  const shot = async (n, clip) => { const r = await cmd('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(OUT + n, Buffer.from(r.data, 'base64')); };
  await cmd('Runtime.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  const go = async (u) => { await cmd('Page.navigate', { url: 'http://127.0.0.1:3101' + u }); await sleep(2500); };
  const cont = async () => { for (let i = 0; i < 20; i++) { if (await ev('typeof splash!=="undefined"&&!!splash')) { await sleep(800); await ev(`$('ksGo').click()`); await sleep(300); return; } await sleep(250); } };
  await go('/');
  await shot('banner.png', { x: 0, y: 200, width: 1600, height: 500 });
  const lineup = (keys, sc, h, title, cols) => `(() => {
    const keys=${JSON.stringify(keys)}, sc=${sc}, H=${h}, W=1600;
    const c=document.createElement('canvas'); c.width=W; c.height=H; c.id='artc';
    Object.assign(c.style,{position:'fixed',left:0,top:0,zIndex:99999}); document.body.appendChild(c);
    const g=c.getContext('2d'); g.imageSmoothingEnabled=false;
    const gr=g.createLinearGradient(0,0,0,H); gr.addColorStop(0,'#0b0306'); gr.addColorStop(1,'#2a0608'); g.fillStyle=gr; g.fillRect(0,0,W,H);
    for(let i=0;i<120;i++){g.fillStyle='rgba(255,'+(60+Math.random()*120|0)+',30,'+Math.random()*0.6+')'; g.fillRect(Math.random()*W,Math.random()*H,2,2);}
    g.fillStyle='#3a0a0c'; g.fillRect(0,H-70,W,4);
    g.font='bold 30px Courier New'; g.textAlign='center'; g.fillStyle='#ff4a24'; g.fillText(${JSON.stringify(title)},W/2,50);
    const step=W/keys.length;
    keys.forEach(([k,name,col],i)=>{ const s=SPR.get(k,0), cx=step*(i+0.5), w=s.r.width*sc, hh=s.r.height*sc;
      const glow=g.createRadialGradient(cx,H-80,4,cx,H-80,90); glow.addColorStop(0,col+'55'); glow.addColorStop(1,'transparent'); g.fillStyle=glow; g.fillRect(cx-100,H-220,200,180);
      g.drawImage(s.r,Math.round(cx-w/2),Math.round(H-72-hh),w,hh);
      g.font='bold 18px Courier New'; g.fillStyle=col; g.fillText(name,cx,H-30); });
  })()`;
  const C = await ev('JSON.stringify(Object.entries(SHARED.CLASSES).map(([k,c])=>[k,c.name,c.color]))');
  await ev(lineup(JSON.parse(C), 7, 330, 'NINE HEROES', 9)); await sleep(200); await shot('heroes.png', { x: 0, y: 0, width: 1600, height: 330 });
  await ev(`document.getElementById('artc').remove()`);
  const B = [['warden','The Warden','#9aa8ff'],['brood','The Brood Mother','#a0e060'],['colossus','The Pyre Colossus','#ff8a2a'],['lich','The Hollow King','#c080ff'],['knight','Malgrath','#ff1a2a']];
  await ev(lineup(B, 4, 380, 'WHAT WAITS BELOW', 5)); await sleep(200); await shot('bosses.png', { x: 0, y: 0, width: 1600, height: 380 });
  for (const [k, n, wait] of [['knight-intro', 'stage.png', 6000], ['throne-combo', 'throne.png', 7500], ['throne-rain', 'rain.png', 4500]]) {
    await go('/?test=' + k + '&cls=' + (k === 'throne-combo' ? 'ninja' : 'gunner')); await cont(); await sleep(1500); await cont();
    await sleep(wait); await shot(n, { x: 0, y: 60, width: 1600, height: 760 });
  }
  br.kill(); process.exit(0);
})().catch((e) => { console.error(e); br.kill(); process.exit(1); });

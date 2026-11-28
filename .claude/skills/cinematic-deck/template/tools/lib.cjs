/* Shared by shots.cjs and export.cjs: find Playwright, serve the deck folder, open the deck in a browser. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain' };

/* Playwright: PLAYWRIGHT_PATH, or whatever is installed here or in a parent folder. Nothing is downloaded by this script. */
function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_PATH, 'playwright', '@playwright/test', 'playwright-core'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch (e) { /* next */ } }
  console.error('Playwright not found. Install it once (npm i -D playwright-core) or set PLAYWRIGHT_PATH to an existing copy, e.g.\n  PLAYWRIGHT_PATH=/path/to/node_modules/playwright node tools/shots.cjs out all');
  process.exit(1);
}

function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p;
      try { p = path.normalize(path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname))); } catch (e) { res.writeHead(400); return res.end(); }
      if (p !== ROOT && !p.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      fs.readFile(p, (err, buf) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(buf);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ url: 'http://127.0.0.1:' + srv.address().port + '/', close: () => srv.close() }));
  });
}

/* Installed Chrome or Edge first (no browser download), then Playwright's own Chromium. Software GL so it works without a GPU. */
async function launch(pw) {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const channels = process.env.PW_CHANNEL ? [process.env.PW_CHANNEL] : ['chrome', 'msedge', undefined];
  let last;
  for (const channel of channels) { try { return await pw.chromium.launch({ channel, args }); } catch (e) { last = e; } }
  throw last;
}

async function openDeck(opts) {
  const pw = loadPlaywright();
  const srv = process.env.DECK_URL ? { url: process.env.DECK_URL, close() {} } : await serve();
  const browser = await launch(pw);
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto(srv.url + (opts && opts.query ? '?' + opts.query : ''), { waitUntil: 'load' });
  await page.waitForFunction(() => window.DK && window.DK.deck && window.DK.deck.cur >= 0);
  await page.waitForTimeout(600);
  const info = await page.evaluate(() => ({ n: window.DK.deck.n, steps: window.DK.deck.stepsOf.slice() }));
  return { page, browser, srv, errors, info, close: async () => { await browser.close(); srv.close(); } };
}

module.exports = { ROOT, openDeck };

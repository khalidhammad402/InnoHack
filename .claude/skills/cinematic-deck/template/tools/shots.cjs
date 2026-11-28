/* Screenshots of slides for visual checks, with an automatic layout audit.
 *
 *   node tools/shots.cjs <outDir> [all | "1.0 2.1 6.3@4000"] [--reduce] [--no-audit]
 *
 *   all            every slide at every step
 *   "2.1@4000"     slide 2, step index 1, wait 4000 ms before the shot (default 2600 ms: long enough for the camera to arrive)
 *   --reduce       reduced-motion mode: checks the still frames and is much faster
 *
 * The audit reports, per shot: content outside the 1920 x 1080 stage, text blocks that overlap each other, text under 14 px,
 * and labels pinned to 3D points that ended up off stage. It finds candidates; look at the screenshot before you change anything.
 * Starts its own local server. Needs Playwright (see tools/lib.cjs).
 */
const path = require('path');
const fs = require('fs');
const { openDeck } = require('./lib.cjs');

const out = path.resolve(process.argv[2] || 'shots');
const what = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 'all';
const reduce = process.argv.includes('--reduce');
const audit = !process.argv.includes('--no-audit');

function auditPage() {
  const deck = document.getElementById('deck'), dr = deck.getBoundingClientRect(), k = dr.width / 1920;
  const slide = deck.querySelector('.slide.active'), found = [];
  const box = e => { const r = e.getBoundingClientRect(); return { x0: (r.left - dr.left) / k, y0: (r.top - dr.top) / k, x1: (r.right - dr.left) / k, y1: (r.bottom - dr.top) / k }; };
  const name = e => (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')) + ' "' + (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 38) + '"';
  const visible = e => e.checkVisibility ? e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : true;
  const ownText = e => [].some.call(e.childNodes, n => n.nodeType === 3 && n.nodeValue.trim().length > 1);
  const texts = [];
  slide.querySelectorAll('*').forEach(e => {
    if (e.closest('.notes') || !visible(e)) return;
    const inSvg = e.ownerSVGElement;
    const b = box(e); if (b.x1 - b.x0 < 1 || b.y1 - b.y0 < 1) return;
    const leafish = ownText(e) || e.tagName === 'IMG' || e.tagName === 'svg' || e.tagName === 'FIGURE';
    if (leafish && !inSvg && (b.x0 < -2 || b.y0 < -2 || b.x1 > 1922 || b.y1 > 1082)) found.push('OUTSIDE STAGE  ' + name(e) + '  [' + [b.x0, b.y0, b.x1, b.y1].map(Math.round).join(', ') + ']');
    if (ownText(e)) {
      const fs = parseFloat(getComputedStyle(e).fontSize) * (inSvg ? inSvg.getBoundingClientRect().width / k / (inSvg.viewBox.baseVal.width || 1) : 1);
      if (fs < 13.5 && !e.closest('.chip')) found.push('SMALL TEXT ' + fs.toFixed(1) + 'px  ' + name(e));
      if (!e.closest('.wi') || e.classList.contains('wi')) texts.push({ e, b });
    }
  });
  slide.querySelectorAll('[data-anchor].offstage').forEach(e => { if (visible(e.parentNode)) found.push('ANCHOR OFF STAGE  ' + e.getAttribute('data-anchor') + '  ' + name(e)); });
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], c = texts[j];
    if (a.e.contains(c.e) || c.e.contains(a.e)) continue;
    const w = Math.min(a.b.x1, c.b.x1) - Math.max(a.b.x0, c.b.x0), h = Math.min(a.b.y1, c.b.y1) - Math.max(a.b.y0, c.b.y0);
    if (w <= 2 || h <= 2) continue;
    const small = Math.min((a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0), (c.b.x1 - c.b.x0) * (c.b.y1 - c.b.y0));
    if (w * h > 0.15 * small) found.push('OVERLAP  ' + name(a.e) + '  <->  ' + name(c.e));
  }
  return found;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const d = await openDeck({ query: reduce ? 'motion=reduce' : '' });
  let list = [];
  if (what === 'all') d.info.steps.forEach((n, i) => { for (let s = 0; s < n; s++) list.push({ s: i + 1, st: s, wait: reduce ? 500 : 2600 }); });
  else list = what.split(/\s+/).filter(Boolean).map(item => { const m = /^(\d+)(?:\.(\d+))?(?:@(\d+))?$/.exec(item); return { s: +m[1], st: +(m[2] || 0), wait: +(m[3] || (reduce ? 500 : 2600)) }; });
  let issues = 0;
  for (const it of list) {
    await d.page.evaluate(([a, b]) => window.DK.deck.go(a - 1, b), [it.s, it.st]);
    await d.page.waitForTimeout(it.wait);
    const file = `s${String(it.s).padStart(2, '0')}-${it.st}${reduce ? '-r' : ''}.png`;
    await d.page.screenshot({ path: path.join(out, file) });
    if (audit) {
      const found = await d.page.evaluate(auditPage);
      if (found.length) { issues += found.length; console.log(file + '\n  ' + found.join('\n  ')); }
    }
  }
  console.log(`${list.length} shots in ${out}` + (audit ? ` · ${issues} layout findings` : ''));
  console.log(d.errors.length ? 'CONSOLE ERRORS:\n' + [...new Set(d.errors)].join('\n') : 'no console errors');
  await d.close();
})().catch(e => { console.error(e); process.exit(1); });

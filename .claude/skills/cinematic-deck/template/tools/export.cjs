/* Export the deck as a PDF (one page per slide, at its last step) for sending by mail or as a fallback on stage.
 *
 *   node tools/export.cjs [out.pdf] [--steps]
 *
 *   --steps   one page per step instead of one per slide
 * Slides are captured in reduced-motion mode, so loops rest on their representative frame (stillT in slides.js).
 * Starts its own local server. Needs Playwright (see tools/lib.cjs).
 */
const path = require('path');
const { openDeck } = require('./lib.cjs');

const outArg = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'deck.pdf';
const allSteps = process.argv.includes('--steps');

(async () => {
  const d = await openDeck({ query: 'motion=reduce' });
  await d.page.addStyleTag({ content: '.chrome-bot, .hint, .pattern { display: none !important; }' });
  const shots = [];
  for (let i = 0; i < d.info.n; i++) {
    const last = d.info.steps[i] - 1;
    for (let st = allSteps ? 0 : last; st <= last; st++) {
      await d.page.evaluate(([a, b]) => window.DK.deck.go(a, b), [i, st]);
      await d.page.waitForTimeout(450);
      shots.push((await d.page.screenshot({ type: 'jpeg', quality: 92 })).toString('base64'));
    }
  }
  const pdf = await d.browser.newPage();
  await pdf.setContent('<style>@page{size:1920px 1080px;margin:0}html,body{margin:0;background:#000}img{display:block;width:1920px;height:1080px;page-break-after:always}</style>' +
    shots.map(b => `<img src="data:image/jpeg;base64,${b}">`).join(''), { waitUntil: 'load' });
  await pdf.pdf({ path: path.resolve(outArg), width: '1920px', height: '1080px', printBackground: true });
  console.log(`${shots.length} pages -> ${path.resolve(outArg)}`);
  await d.close();
})().catch(e => { console.error(e); process.exit(1); });

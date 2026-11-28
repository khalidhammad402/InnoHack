# Quick Quotes

A quote helper for small carpentry and fit-out firms, built on the anti-slop starter kit below.
Dictate or type what a customer wants; Quick Quotes turns known objects (tables, bookcases, wall
shelves) into material and labour lines priced from a real price catalogue. Anything it cannot work
out exactly is marked yellow for a person to price by hand.

"Send quote" freezes the quote the customer receives. Every note or edit after that is recorded as
a change against it, with the amount it adds or saves. "Create invoice" builds the invoice as
accepted quote + changes after the quote + total, checked to the cent, and stays editable. The
firm's own rules (waste, oil use, markup, validity, payment days) are on the Policy page. Quote and
invoice print to PDF.

**The AI never sets a price.** It only fills in a form (object, sizes, material). All money is
calculated by `site/quote.js` from `site/data.js`, and the checks prove it.

## Run it (Node 20+)

1. `npm install`
2. Copy `.env.example` to `.env` and put your Anthropic API key after `ANTHROPIC_API_KEY=`. Never commit `.env`.
3. `npm start`, then open http://localhost:3000 (voice input needs Chrome or Edge; typing works everywhere).
4. `node checks/all.mjs` must end with `RESULT: all checks passed`.

To start with empty demo data, click **Reset the demo data** (the round arrow in the left rail).
A second copy of the server (a test run, a rehearsal on another port) shares `data/store.json` with
the first one unless it is started with its own folder: `DATA_DIR=some/other/folder PORT=3001 npm start`.

## The presentation is part of the app

There is no separate slide deck. **Present** (top right) opens the pitch over the app: eight pitch
slides (one key press each), then the live demo, then the closing slide. The live demo plays itself in the real app: scene by
scene it types the notes, chooses, clicks and scrolls, following the nine scenes in `DEMO.md`. It
has no buttons: the arrow keys move on or back and `Esc` closes it. `P` opens a presenter window with the script for every step. Figures on the
slides carry a label: `A` is an assumption or target, `P` is our own proof; click one to see where
it comes from. The steps, keys and the full demo workflow are in `DEMO.md`.

Without the server (for example the GitHub Pages copy), Quick Quotes runs in the browser only: data is
saved in that browser and items are added by hand; reading notes needs the server and an API key.

## Where things are

| Part | Where |
| --- | --- |
| Pricing rules and recipes | `site/quote.js` |
| Material prices (real retail prices, 28 Nov 2026, with sources) and starting labour rates | `site/data.js` |
| Screens | `site/index.html`, `site/app.js`, `site/style.css`, drawings and icons in `site/art.js` |
| Presentation, demo guide and presenter window | `site/present.js`, `site/present.css` |
| Fonts (Inter, Inter Tight, JetBrains Mono, open licence, bundled) | `site/assets/fonts/` |
| Brand logo (also the browser tab icon) | `site/assets/logo.png` |
| Server (storage in `data/`, Claude call, checks) | `server.mjs` |
| AI guards (no money fields, personal data masked) | `server/guards.mjs`, tested by `checks/guards.mjs` |
| Invoice = quote + changes, to the cent | `changesSince` / `reconcile` in `site/quote.js`, tested by `checks/invoice.mjs` |
| Starting policy values | `POLICY` in `site/data.js` |
| Confirmed cases | `cases/cases.json` |
| Decisions and change log | `WORKLOG.md` |

## What Quick Quotes does not do yet

- Only three recipes: table or desk, bookcase, wall shelf. Everything else is yellow.
- Prices are public retail prices from one day, not a firm's trade prices. Labour rates are team placeholders.
- No discount or minimum-order rules yet; the Policy page covers waste, oil, markup, validity and payment days.
- Recipes cannot be added from the app yet; new objects are priced by hand as yellow items.
- No customer approval page: the owner sends PDFs and records the customer's answer by hand.
- PDFs come from the browser's print dialog ("Save as PDF").
- Reading notes needs the local server; the GitHub Pages copy works in the browser only, without notes.
- Names spoken inside a note are not masked; only the customer field, emails and phone numbers are.
- Forge & Frame is a fictional company.

---

# Anti-slop starter kit

AI makes it easy to build something that looks finished and is wrong. This kit is a tiny
business helper that cannot go live while it is wrong: every change runs the checks, and
only a change that passes them is deployed.

You need a GitHub account. You do not need to install anything for steps 1 to 5.

## What is in the box

| Part | Where | What it does |
| --- | --- | --- |
| The helper | `site/` | A quote calculator for a painting business. `site/quote.js` holds the rules. |
| The real cases | `cases/cases.json` | Jobs with the answer the owner confirmed. |
| The checks | `checks/` | Run every case, scan the site for filler and leftovers, catch a changed answer, and test themselves. |
| The pipeline | `.github/workflows/pipeline.yml` | Runs the checks on every change. Deploys only when they pass. |
| The hook | `.claude/settings.json` | Makes Claude Code run the checks after every edit and before it says "done". |
| The rules | `CLAUDE.md` | What Claude must and must not do in this project. |

## Step 1: make it yours (2 minutes)

1. Click **Use this template**, then **Create a new repository**.
2. Give it a name, keep it **Public**, click **Create repository**.

## Step 2: watch the pipeline (2 minutes)

1. Open the **Actions** tab of your new repository.
2. Open the run called **Pipeline**. The **Checks** job turns green.
3. Click **Checks**, then **Run every check**, and read the output: 4 of 4 cases correct.
4. **Go live** is grey for now. It is skipped until you switch the site on in step 3.

If there is no run yet, click **Pipeline** on the left, then **Run workflow**.

## Step 3: go live (3 minutes)

1. Open **Settings**, then **Pages**.
2. Under **Source**, choose **GitHub Actions**.
3. Go back to **Actions**, open **Pipeline**, click **Run workflow**.
4. **Go live** now runs. When it is green, open the link shown on that job. That is your live helper.

## Step 4: break it on purpose (5 minutes)

1. Open `site/quote.js` and click the pencil.
2. Change `VAT_RATE = 0.19` to `VAT_RATE = 0.91`. Click **Commit changes**.
3. Open **Actions**. **Checks** turns red, and nothing after it runs.
4. Reload your live helper. It still shows the right totals: the wrong version never went live.
5. Change it back to `0.19` and commit. Green again, and deployed.

## Step 5: a new rule starts as a case (6 minutes)

The owner tells you: "Jobs over 100 m² get 10% off the labour."

1. Open `cases/cases.json`, click the pencil, and add this case before the final `]`.
   Put a comma after the `}` of the case above it.

   ```json
   {
     "name": "Big job: 10% off labour over 100 m²",
     "input": { "areaM2": 120, "coats": 1, "distanceKm": 0 },
     "expected": { "net": 1350.0, "vat": 256.5, "gross": 1606.5 },
     "confirmedBy": "Owner, said in the interview"
   }
   ```

2. Commit. The pipeline turns red: 4 of 5 correct. The helper does not know the rule yet.
3. Now teach it. In `site/quote.js`, replace the line that starts with `const labourCents` with:

   ```js
   const fullLabourCents = Math.round(areaM2 * RATE_PER_M2_CENTS * coats);
   const labourCents = areaM2 > 100 ? Math.round(fullLabourCents * 0.9) : fullLabourCents;
   ```

4. Commit. 5 of 5 correct, and the new rule is live.

With Claude Code you skip step 3: you say "make the new case pass" and Claude writes it.
The case is what keeps Claude honest.

## Step 6: the hook, with Claude Code

This step needs Claude Code and Node.js on your laptop.

1. Clone your repository and open it in Claude Code.
2. Ask for a change, for example: "Add a rule: weekend jobs cost 20% more."
3. Watch what happens. After every edit the hook runs the checks. If Claude tries to finish
   while a check is red, the hook sends it back to work with the failure in front of it.
4. Claude will ask you for a confirmed case, because `CLAUDE.md` tells it not to invent one.

Run the checks yourself at any time:

```
node checks/all.mjs
```

## Use it for your own business

1. Replace the rules in `site/quote.js` and the page in `site/` with your own helper.
2. Replace the cases in `cases/cases.json` with real cases from your business. Aim for five.
   Each one needs an answer the business confirmed, and who confirmed it.
3. The kit will not let the four painting cases vanish without a word. Say that you retired
   them: replace the content of `cases/retired.json` with this.

   ```json
   [
     { "name": "Standard job: living room, two coats, nearby", "agreedBy": "Our team: sample case, not our business" },
     { "name": "Small job: the minimum order applies", "agreedBy": "Our team: sample case, not our business" },
     { "name": "Far away: travel is charged beyond 10 km", "agreedBy": "Our team: sample case, not our business" },
     { "name": "Exactly at the free travel limit: no travel charge", "agreedBy": "Our team: sample case, not our business" }
   ]
   ```

4. Keep the checks, the hook and the pipeline. Add checks; do not remove them.
5. Fill in `PITCH.md` as you go.

## What the checks refuse

| Line in the output | What it means | What to do |
| --- | --- | --- |
| `WRONG` | A case gives a different answer from the one the business confirmed. | Fix the helper, not the case. |
| `MOVED` | A confirmed answer changed with no new confirmation, or a case vanished. | Put it back, or say who confirmed the change. |
| `SLOP` | Filler or an unfinished marker is on a page a customer sees. | Finish the text or remove it. |
| `BROKEN` | A check was weakened or crashed. | Repair the check. A check that cannot fail proves nothing. |

## When something goes wrong

- **"cases/cases.json is not valid JSON"**: a comma is missing between two cases, or there is one
  too many after the last one. The message gives the line.
- **No run in the Actions tab**: click **Pipeline** on the left, then **Run workflow**.
- **Go live stays grey**: the site is switched off. Do step 3. If **Pages** offers no
  **GitHub Actions** source, the repository is private: make it public in **Settings**.
- **Checks are red and you do not know why**: open the run, click **Checks**, then
  **Run every check**. Every problem is one line that says what is wrong.
- **The hook does nothing in Claude Code**: it needs Node.js. Run `node --version`. Then run
  `node checks/all.mjs` yourself; the pipeline runs the same checks either way.

## What this kit does not do

- It does not call an AI model while the helper runs. If your helper does, keep the key off
  the page and out of the repository.
- The slop scan only finds known markers. It does not judge whether your text is good.
- The cases only prove what they cover. A rule with no case is unchecked.

## Licence

MIT. See `LICENSE`. Copy it, change it, use it for your own projects.

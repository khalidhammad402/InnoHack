import { RECIPES, priceItem, totals, lineCents, materialNet, changesSince, reconcile } from "./quote.js";
import { VAT_RATE, MATERIALS, LABOUR, POLICY } from "./data.js";
import { icon, paintIcons, recipeArt } from "./art.js";
import { initPresent, isPresenterWindow, renderPresenter } from "./present.js";

// ---------- state and saving ----------
// With the local server: data lives in data/store.json and notes are read by Claude.
// Without it (for example the GitHub Pages copy): data lives in this browser, notes are typed in as items by hand.
let store = null;
let local = false;
let present = null; // the built-in presentation (set at start)
const LOCAL_KEY = "livequote-store";
const view = document.getElementById("view");
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const eur = (cents) => money.format(cents / 100);
const signed = (cents) => (cents > 0 ? "+" : cents < 0 ? "−" : "") + money.format(Math.abs(cents) / 100);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const uid = () => Math.random().toString(36).slice(2, 9);
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const copy = (x) => JSON.parse(JSON.stringify(x));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SIZE_KEYS = ["length", "width", "height", "depth", "shelves"];
const COMPANY = "Forge &amp; Frame";

async function api(path, options = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}
const seed = () => ({ materials: copy(MATERIALS), labour: copy(LABOUR), policy: { ...POLICY }, projects: [], events: [] });
let saveTimer = null;
function save() {
  if (local) return localStorage.setItem(LOCAL_KEY, JSON.stringify(store));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    api("/api/store", { method: "PUT", body: JSON.stringify({ materials: store.materials, labour: store.labour, policy: store.policy, projects: store.projects }) })
      .catch((e) => toast(`Not saved: ${e.message}`, true));
  }, 300);
}
function logEvent(kind, detail) {
  if (!local) return api("/api/event", { method: "POST", body: JSON.stringify({ kind, detail }) }).catch(() => {});
  store.events = [{ at: new Date().toISOString(), kind, detail }, ...(store.events || [])].slice(0, 200);
  save();
}

function toast(text, error = false) {
  const t = document.getElementById("toast");
  t.textContent = text;
  t.className = error ? "error" : "";
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => (t.hidden = true), 4500);
}

// A question with two answers, asked inside the page (so the automatic demo can answer it too).
function ask(message, okLabel = "OK", danger = false) {
  return new Promise((resolve) => {
    const d = document.getElementById("ask");
    d.innerHTML = `<form method="dialog"><p>${esc(message)}</p><div class="actions"><button type="submit" value="no">Cancel</button><button type="submit" value="yes" class="${danger ? "danger-fill" : "primary"}" data-ok>${esc(okLabel)}</button></div></form>`;
    d.returnValue = "no";
    d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
    d.showModal();
    d.querySelector("[data-ok]").focus();
  });
}

// Quote and invoice go to the print dialog ("Save as PDF"). While the demo guide is open they are
// shown on screen instead, because a page cannot operate the print dialog by itself.
function showDocument(title) {
  if (!present?.inDemo()) return window.print();
  const box = document.getElementById("preview");
  box.innerHTML = `<div class="preview-bar"><b>${esc(title)}</b><span>The document as the customer gets it</span><button type="button" data-print>Print or save as PDF</button><button type="button" data-close>Close</button></div><div class="paper">${document.getElementById("print").innerHTML}</div>`;
  box.hidden = false;
  box.scrollTop = 0;
  const close = () => { box.hidden = true; box.innerHTML = ""; removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  box.querySelector("[data-close]").addEventListener("click", close);
  box.querySelector("[data-print]").addEventListener("click", () => window.print());
  box.querySelector("[data-close]").focus({ preventScroll: true });
}

// ---------- project helpers ----------
const policy = () => ({ ...POLICY, ...(store.policy || {}) });
const data = () => ({ materials: store.materials, labour: store.labour, policy: policy() });
const project = (id) => store.projects.find((p) => p.id === id);
const materialName = (id) => store.materials.find((m) => m.id === id)?.name || id || "no material";
const lastQuote = (p) => p.quotes[p.quotes.length - 1] || null;

function touch(item, why) {
  item.lastChange = { at: new Date().toISOString(), why };
}
function reprice(item, why) {
  const r = priceItem(item, data());
  item.status = r.status;
  item.reasons = r.reasons;
  item.lines = r.lines;
  item.confirmed = false;
  touch(item, why);
}
// An item is open while it is yellow and nobody has confirmed hand-made lines for it.
const isOpen = (item) => item.status === "yellow" && !item.confirmed;
const projectLines = (p) => p.items.flatMap((i) => i.lines);
const openItems = (p) => p.items.filter(isOpen);
const changesOf = (p) => (lastQuote(p) ? changesSince(lastQuote(p).items, p.items) : []);

function snapshot(p, reason) {
  p.versions.push({ n: p.versions.length + 1, at: new Date().toISOString(), reason, netCents: totals(projectLines(p)).netCents, items: p.items.length });
}
function newItem(p, fields, why) {
  const item = { id: `I${p.items.length + 1}-${uid()}`, note: "", material: null, ...fields };
  reprice(item, why);
  p.items.push(item);
  return item;
}

function applyOperations(p, result, why) {
  let changed = 0;
  for (const op of result.operations) {
    if (op.action === "remove") {
      const before = p.items.length;
      p.items = p.items.filter((i) => i.id !== op.target);
      changed += before - p.items.length;
      continue;
    }
    if (op.action === "change") {
      const item = p.items.find((i) => i.id === op.target);
      if (item) {
        for (const k of [...SIZE_KEYS, "material"]) if (op[k] !== null && op[k] !== undefined) item[k] = op[k];
        if (op.label) item.label = op.label;
        if (op.note) item.note = op.note;
        reprice(item, why);
        changed++;
        continue;
      }
    }
    for (let n = 0; n < Math.max(1, op.quantity || 1); n++) {
      const fields = { type: op.type === "other" ? `other:${op.label}` : op.type, label: op.label, note: op.note || "", material: op.material };
      for (const k of SIZE_KEYS) fields[k] = op[k];
      newItem(p, fields, why);
      changed++;
    }
  }
  return changed;
}

// What the customer is being charged right now: the invoice once there is one, else the project items.
const quoteOf = (p) => (p.invoice && p.quotes.find((q) => q.n === p.invoice.quoteN)) || lastQuote(p);
const itemsNow = (p) => (p.invoice ? p.invoice.items : p.items);
const linesNow = (p) => itemsNow(p).flatMap((i) => i.lines);
const changesNow = (p) => (quoteOf(p) ? changesSince(quoteOf(p).items, itemsNow(p)) : []);
// 0 draft, 1 quote sent, 2 changes recorded after the quote, 3 invoiced
const stageOf = (p) => (p.invoice ? 3 : !lastQuote(p) ? 0 : changesNow(p).length ? 2 : 1);
function kindSplit(lines) {
  const cents = { material: 0, labour: 0, free: 0 };
  for (const l of lines) cents[l.kind in cents ? l.kind : "free"] += lineCents(l);
  return cents;
}

// ---------- routing ----------
function route() {
  if (!store) return;
  store.projects.forEach((p) => { p.quotes ||= []; p.versions ||= []; p.notes ||= []; });
  const [, page, id] = (location.hash || "#/projects").split("/");
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const on = a.dataset.nav === (page === "project" ? "projects" : page || "projects");
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  const pages = { projects: viewProjects, project: () => viewProject(id), materials: viewMaterials, labour: viewLabour, policy: viewPolicy, recipes: viewRecipes, checks: viewChecks };
  (pages[page] || viewProjects)();
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}
window.addEventListener("hashchange", route);

const localBanner = () =>
  local ? `<p class="banner">This copy runs only in your browser: data is saved here, and items are added by hand. Reading voice and text notes needs the local server with an API key (see the README).</p>` : "";

// ---------- Projects ----------
function projectStatus(p) {
  if (p.invoice) return `Invoiced ${p.invoice.number}`;
  const q = lastQuote(p);
  if (!q) return "Draft";
  const n = changesOf(p).length;
  return `Quote v${q.n} sent${n ? `, ${plural(n, "change")} since` : ""}`;
}
const STAGES = [
  ["note", "Draft", "A note becomes priced items"],
  ["send", "Quote sent", "Frozen as the customer received it"],
  ["swap", "Changes recorded", "Every change after the quote, with its amount"],
  ["invoice", "Invoiced", "Quote plus changes, checked to the cent"],
];
function tileHtml(p) {
  const lines = linesNow(p);
  const t = totals(lines);
  const stage = stageOf(p);
  const open = openItems(p).length;
  const changes = changesNow(p);
  const delta = changes.reduce((s, c) => s + c.deltaCents, 0);
  const split = kindSplit(lines);
  const pct = (c) => (t.netCents > 0 ? (Math.max(0, c) / t.netCents) * 100 : 0);
  const steps = ["Note", "Quote", "Changes", "Invoice"]
    .map((name, n) => `<li class="${n === stage ? "now" : n < stage && (n !== 2 || changes.length) ? "done" : ""}">${name}</li>`)
    .join("");
  return `<a class="tile" href="#/project/${esc(p.id)}">
    <div class="tile-top"><span class="mono">${esc(p.number)}</span><span class="pill ${stage === 0 ? "grey" : "manual"}">${esc(projectStatus(p))}</span></div>
    <div><h3>${esc(p.title)}</h3><p class="who">${esc(p.customer)}</p></div>
    <ol class="track" aria-label="Progress: ${esc(STAGES[stage][1])}">${steps}</ol>
    <div class="tile-num"><span class="big">${eur(t.netCents)}</span><span class="muted">${p.invoice ? "invoice net" : "net now"}</span>${changes.length ? `<span class="delta" title="Changes since quote v${quoteOf(p).n}">${signed(delta)}</span>` : ""}</div>
    <div class="split" role="img" aria-label="Materials ${eur(split.material)}, labour ${eur(split.labour)}${split.free ? `, other lines ${eur(split.free)}` : ""}"><i class="mat" style="width:${pct(split.material)}%"></i><i class="lab" style="width:${pct(split.labour)}%"></i><i class="free" style="width:${pct(split.free)}%"></i></div>
    <div class="tile-foot"><span>${plural(itemsNow(p).length, "item")}</span>${open ? `<span class="pill yellow">${open} open</span>` : ""}${changes.length ? `<span>${plural(changes.length, "change")} since quote v${quoteOf(p).n}</span>` : ""}</div>
  </a>`;
}
function viewProjects() {
  const list = store.projects.slice().reverse();
  const net = list.reduce((s, p) => s + totals(linesNow(p)).netCents, 0);
  const changes = list.flatMap(changesNow);
  const changeNet = changes.reduce((s, c) => s + c.deltaCents, 0);
  const open = list.reduce((s, p) => s + openItems(p).length, 0);
  const openIn = list.filter((p) => openItems(p).length).length;
  const counts = STAGES.map((_, n) => list.filter((p) => stageOf(p) === n).length);
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head"><div><h1>Projects</h1><p class="sub">Every enquiry becomes a project: send the quote, record changes on site, then invoice quote plus changes.</p></div></div>
    <div class="overview">
      <section class="overview-main" aria-label="All projects">
        <div class="stats crop">
          <div class="stat"><div class="label">Net in work</div><div class="big">${eur(net)}</div><div class="foot">across ${plural(list.length, "project")}</div></div>
          <div class="stat"><div class="label">Changes after quotes</div><div class="big">${changes.length ? signed(changeNet) : eur(0)}</div><div class="foot">${changes.length ? `${plural(changes.length, "change")} recorded, none given away` : "no changes recorded yet"}</div></div>
          <div class="stat"><div class="label">Waiting for a person</div><div class="big ${open ? "warn" : ""}">${open}</div><div class="foot">${open ? `yellow ${open === 1 ? "item" : "items"} in ${plural(openIn, "project")}` : "nothing is blocked"}</div></div>
        </div>
        <div class="tiles-head"><h2>${list.length ? "All projects" : "No projects yet"}</h2>${list.length ? `<div class="legend"><span>Materials</span><span class="lab">Labour</span><span class="free">Other lines</span></div>` : ""}</div>
        ${list.length ? `<div class="tiles">${list.map(tileHtml).join("")}</div>` : `<div class="empty">Create the first project with the form${matchMedia("(max-width: 1280px)").matches ? " above" : " on the right"}. Then dictate what the customer wants.</div>`}
      </section>
      <aside class="overview-side" aria-label="New project">
        <div>
          <div class="side-title"><div><h2>New project</h2><p>One enquiry, one project</p></div></div>
          <form id="new" class="new-form crop">
            <label class="field">Customer<input name="customer" required autocomplete="off" placeholder="Café Lindner…" /></label>
            <label class="field">Project<input name="title" required autocomplete="off" placeholder="Shop fit-out, Nuremberg…" /></label>
            <button class="primary" type="submit">Create project</button>
          </form>
        </div>
        <ul class="stages crop" aria-label="Projects by stage">
          ${STAGES.map(([glyph, name, what], n) => `<li><span class="glyph">${icon(glyph)}</span><span class="what"><b>${name}</b><span>${what}</span></span><span class="count ${counts[n] ? "" : "zero"}" aria-label="${plural(counts[n], "project")}">${counts[n]}</span></li>`).join("")}
        </ul>
      </aside>
    </div>`;
  view.querySelector("#new").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const p = { id: uid(), number: `P-2026-${String(store.projects.length + 1).padStart(3, "0")}`, customer: f.get("customer").trim(), title: f.get("title").trim(), created: new Date().toISOString(), notes: [], items: [], versions: [], quotes: [], invoice: null };
    store.projects.push(p);
    save();
    location.hash = `#/project/${p.id}`;
  });
}

// ---------- Project page ----------
function stepperHtml(p) {
  const stage = stageOf(p);
  const q = quoteOf(p);
  const changes = changesNow(p);
  const delta = changes.reduce((s, c) => s + c.deltaCents, 0);
  const steps = [
    ["note", "Note", `${plural(p.notes.length, "note")}, ${plural(p.items.length, "item")}`],
    ["send", "Quote", q ? `v${q.n} sent ${day(q.sentAt)}` : "Not sent yet"],
    ["swap", "Changes", !q ? "Tracked after the quote" : changes.length ? `${changes.length} since v${q.n}, ${signed(delta)}` : "None since the quote"],
    ["invoice", "Invoice", p.invoice ? `${p.invoice.number}, ${day(p.invoice.date)}` : "Quote plus changes"],
  ];
  return `<ol class="stepper" aria-label="Where this project stands">${steps
    .map(([glyph, name, sub], n) => `<li class="${n === stage ? "now" : n < stage && (n !== 2 || changes.length) ? "done" : ""}"${n === stage ? ' aria-current="step"' : ""}><span class="dot">${icon(glyph, 16)}</span><span><b>${name}</b><span>${esc(sub)}</span></span></li>`)
    .join("")}</ol>`;
}
const crumb = `<a class="crumb" href="#/projects">${icon("back", 14)}Projects</a>`;

function viewProject(id) {
  const p = project(id);
  if (!p) return (location.hash = "#/projects");
  if (p.invoice) return viewInvoice(p);
  const t = totals(projectLines(p));
  const open = openItems(p);
  const q = lastQuote(p);
  const changes = changesOf(p);
  const quoteButton = !q
    ? `<button id="sendQuote" class="primary" ${!p.items.length ? "disabled" : ""}>Send quote</button>`
    : changes.length
      ? `<button id="reprintQuote">Quote v${q.n} PDF</button><button id="sendQuote">Send revised quote (v${q.n + 1})</button>`
      : `<button id="reprintQuote">Quote v${q.n} PDF</button>`;
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head">
      <div>${crumb}<h1>${esc(p.title)}</h1><p class="sub"><span class="mono">${esc(p.number)}</span> &nbsp;${esc(p.customer)} &nbsp;<span class="pill ${q ? "manual" : "grey"}">${esc(projectStatus(p))}</span></p></div>
      <div class="actions">${quoteButton}<button id="invoice" class="${q ? "primary" : ""}" ${!q ? "disabled title=\"Send the quote first\"" : ""}>Create invoice</button></div>
    </div>
    ${stepperHtml(p)}
    ${open.length ? `<p class="blocked">${icon("alert", 16)}${open.length} yellow item${open.length > 1 ? "s" : ""} still open. Add the lines by hand and confirm them before you send anything.</p>` : ""}
    <div class="page-body"><div class="grid2">
      <section>
        <div class="card composer">
          <h2>Add a note</h2>
          <textarea id="noteText" aria-label="Note" ${local ? "disabled" : ""} placeholder="${local ? "Reading notes needs the local server. Use “Add item” instead." : "Dictate or type what the customer wants, e.g. an oak dining table 180 x 90 x 75 cm and a white bookcase 80 x 30 x 200 cm with 5 shelves…"}"></textarea>
          <div class="row">
            <button id="mic" class="mic" type="button" ${local ? "disabled" : ""}>${icon("mic", 16)}<span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span data-mic-label>Record</span></button>
            <button id="readNote" class="primary" type="button" ${local ? "disabled" : ""}>Read note</button>
          </div>
          <p class="src" id="noteStatus" aria-live="polite"></p>
        </div>
        <div class="card">
          <h2>Notes</h2>
          ${p.notes.length ? p.notes.slice().reverse().map((n) => `<div class="note"><time>${when(n.at)}${n.afterQuote ? `, after quote v${n.afterQuote}` : ""}</time>${esc(n.text)}${n.questions?.length ? `<ul class="questions">${n.questions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`).join("") : `<p class="muted">No notes yet. Record one above.</p>`}
        </div>
        <div class="card">
          <h2>History</h2>
          ${p.versions.length ? `<ol class="history">${p.versions.slice().reverse().map((v) => `<li><span class="v">v${v.n}</span><span>${esc(v.reason)}<div class="src">${when(v.at)}</div></span><span class="amt">${eur(v.netCents)}</span></li>`).join("")}</ol>` : `<p class="muted">Every note, quote and invoice is recorded here.</p>`}
        </div>
      </section>
      <section>
        ${q ? changesCard(p, q, changes) : ""}
        <div class="card">
          <div class="bar items-head"><h2>Items${q ? " now" : ""}</h2>
            <form id="addItem" class="row">
              <select name="type" aria-label="Kind of item">${Object.entries(RECIPES).map(([k, r]) => `<option value="${k}">${esc(r.label)}</option>`).join("")}<option value="other">Something else</option></select>
              <input name="label" placeholder="Name, e.g. Oak table…" aria-label="Item name" autocomplete="off" required />
              <button type="submit">Add item</button>
            </form>
          </div>
          ${p.items.length ? p.items.map((i) => itemHtml(i)).join("") : `<div class="empty">Add a note${local ? "" : " or an item"} and Quick Quotes turns it into priced lines.</div>`}
          ${p.items.length ? totalsHtml(t) : ""}
        </div>
      </section>
    </div></div>`;
  bindProject(p);
}

function changesCard(p, q, changes) {
  const r = reconcile(q.items, p.items);
  return `<div class="card changes">
    <h2>Since quote v${q.n}, sent ${day(q.sentAt)}</h2>
    ${changes.length ? `<table><tbody>${changes.map((c) => `<tr><td><span class="pill ${c.kind === "removed" ? "grey" : c.kind === "added" ? "green" : "manual"}">${c.kind}</span> ${esc(c.label)}${c.why ? `<div class="src">${esc(c.why)}</div>` : ""}</td><td class="num src">${c.kind === "changed" ? `${eur(c.beforeCents)} → ${eur(c.afterCents)}` : ""}</td><td class="num">${signed(c.deltaCents)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">No changes since the customer received the quote.</p>`}
    <table class="totals"><tbody>
      <tr><td>Quote v${q.n} (net)</td><td class="num">${eur(r.quoteNet)}</td></tr>
      <tr><td>Changes</td><td class="num">${signed(r.changeNet)}</td></tr>
      <tr class="grand"><td>Net now</td><td class="num">${eur(r.currentNet)}</td></tr></tbody></table>
  </div>`;
}

function statusPill(i) {
  if (i.status === "green") return `<span class="pill green">Green</span>`;
  if (i.confirmed) return `<span class="pill manual">Manual</span>`;
  return `<span class="pill yellow">Yellow</span>`;
}
function lineRows(lines, attr) {
  return lines
    .map((l, n) => `<tr><td><input class="wide" ${attr}="${n}" data-f="description" aria-label="Line description" value="${esc(l.description)}" />${l.source ? `<div class="src">${esc(l.source)}</div>` : ""}</td>
      <td class="num"><input class="num" type="number" step="0.001" ${attr}="${n}" data-f="qty" aria-label="Quantity" value="${l.qty}" /></td><td>${esc(l.unit)}</td>
      <td class="num"><input class="num" type="number" step="0.01" ${attr}="${n}" data-f="unitNet" aria-label="Unit price, net" value="${Number(l.unitNet).toFixed(2)}" /></td>
      <td class="num">${eur(lineCents(l))}</td><td><button class="link danger" data-del="${n}" aria-label="Remove line: ${esc(l.description)}">Remove</button></td></tr>`)
    .join("");
}
const LINE_HEAD = `<thead><tr><th>Line</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price (net)</th><th class="num">Total</th><th></th></tr></thead>`;
const addRowHtml = () => `
  <select data-add-material aria-label="Add a material line"><option value="">Add material…</option>${store.materials.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select>
  <select data-add-labour aria-label="Add a labour line"><option value="">Add labour…</option>${store.labour.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}</select>
  <button data-add-free type="button">Add free line</button>`;
function itemHtml(i) {
  const recipe = RECIPES[i.type];
  const t = totals(i.lines);
  const sizes = recipe
    ? `<div class="sizes">${recipe.needs.map((k) => `<label class="field">${k}${k === "shelves" ? "" : " (cm)"}<input type="number" min="0" inputmode="decimal" data-size="${k}" value="${i[k] ?? ""}" /></label>`).join("")}
       <label class="field">material<select data-material>${["", ...recipe.materials].map((m) => `<option value="${m}" ${m === (i.material || "") ? "selected" : ""}>${m ? esc(materialName(m)) : "choose"}</option>`).join("")}</select></label></div>`
    : "";
  return `<div class="item ${isOpen(i) ? "yellow" : ""}" data-item="${i.id}">
    <div class="item-head">${statusPill(i)}<span class="title">${esc(i.label || i.type)}</span><span class="num">${eur(t.netCents)}</span><button class="link danger" data-remove-item>Delete item</button></div>
    <div class="item-body">
      ${i.status === "yellow" ? `<div class="reasons"><strong>${i.confirmed ? "Priced by hand." : "Quick Quotes cannot price this exactly."}</strong><ul>${i.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
      ${i.note ? `<p class="src">Customer note: ${esc(i.note)}</p>` : ""}
      ${sizes}
      ${i.lines.length ? `<table class="lines">${LINE_HEAD}<tbody>${lineRows(i.lines, "data-line")}</tbody></table>` : ""}
      <div class="row add-row">
        ${addRowHtml()}
        ${isOpen(i) ? `<button class="primary" data-confirm ${i.lines.length ? "" : "disabled"} type="button">Confirm hand-made lines</button>` : ""}
      </div>
    </div></div>`;
}
function totalsHtml(t) {
  return `<table class="totals"><tbody>
    <tr><td>Net</td><td class="num">${eur(t.netCents)}</td></tr>
    <tr><td>VAT ${Math.round(VAT_RATE * 100)}%</td><td class="num">${eur(t.vatCents)}</td></tr>
    <tr class="grand"><td>Total</td><td class="num">${eur(t.grossCents)}</td></tr></tbody></table>`;
}

// Hand edits to one item's lines (shared by the project page and the invoice editor).
function bindLines(root, items, rerender) {
  const itemOf = (el) => items.find((i) => i.id === el.closest("[data-item]").dataset.item);
  root.querySelectorAll("[data-line]").forEach((el) => el.addEventListener("change", () => {
    const i = itemOf(el);
    const line = i.lines[Number(el.dataset.line)];
    line[el.dataset.f] = el.dataset.f === "description" ? el.value : Number(el.value) || 0;
    if (el.dataset.f !== "description") line.source = `${line.source ? line.source.replace(/ · edited$/, "") : "By hand"} · edited`;
    touch(i, "Edited by hand");
    rerender();
  }));
  root.querySelectorAll("[data-del]").forEach((el) => el.addEventListener("click", () => {
    const i = itemOf(el);
    i.lines.splice(Number(el.dataset.del), 1);
    touch(i, "Edited by hand");
    rerender();
  }));
  root.querySelectorAll("[data-add-material]").forEach((el) => el.addEventListener("change", () => {
    const m = store.materials.find((x) => x.id === el.value);
    if (!m) return;
    const i = itemOf(el);
    i.lines.push({ kind: "material", ref: m.id, description: m.name, qty: 1, unit: m.unit, unitNet: materialNet(m, policy()), source: `${m.supplier}, ${m.date} · by hand` });
    touch(i, "Edited by hand");
    rerender();
  }));
  root.querySelectorAll("[data-add-labour]").forEach((el) => el.addEventListener("change", () => {
    const l = store.labour.find((x) => x.id === el.value);
    if (!l) return;
    const i = itemOf(el);
    i.lines.push({ kind: "labour", ref: l.id, description: l.name, qty: 1, unit: "h", unitNet: Number(l.rate), source: "Labour rate · by hand" });
    touch(i, "Edited by hand");
    rerender();
  }));
  root.querySelectorAll("[data-add-free]").forEach((el) => el.addEventListener("click", () => {
    const i = itemOf(el);
    i.lines.push({ kind: "free", ref: null, description: "Describe this line", qty: 1, unit: "pcs", unitNet: 0, source: "By hand" });
    touch(i, "Edited by hand");
    rerender();
  }));
}

function bindProject(p) {
  const rerender = () => { save(); viewProject(p.id); };
  const itemOf = (el) => p.items.find((i) => i.id === el.closest("[data-item]").dataset.item);
  bindLines(view, p.items, rerender);

  view.querySelectorAll("[data-size]").forEach((el) => el.addEventListener("change", () => {
    const i = itemOf(el);
    i[el.dataset.size] = el.value === "" ? null : Number(el.value);
    reprice(i, "Edited by hand");
    rerender();
  }));
  view.querySelectorAll("[data-material]").forEach((el) => el.addEventListener("change", () => {
    const i = itemOf(el);
    i.material = el.value || null;
    reprice(i, `Material set to ${materialName(i.material)}`);
    rerender();
  }));
  view.querySelectorAll("[data-remove-item]").forEach((el) => el.addEventListener("click", async () => {
    const i = itemOf(el);
    if (!(await ask(`Delete "${i.label || i.type}" from this project?`, "Delete item", true))) return;
    p.items = p.items.filter((x) => x !== i);
    snapshot(p, `Deleted ${i.label || i.type}`);
    rerender();
  }));
  view.querySelectorAll("[data-confirm]").forEach((el) => el.addEventListener("click", () => {
    const i = itemOf(el);
    i.confirmed = true;
    touch(i, "Priced by hand");
    snapshot(p, `Priced by hand: ${i.label || i.type}`);
    rerender();
  }));
  view.querySelector("#addItem").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const type = f.get("type");
    const label = f.get("label").trim();
    newItem(p, { type: type === "other" ? `other:${label}` : type, label }, "Added by hand");
    snapshot(p, `Added ${label}`);
    rerender();
  });

  view.querySelector("#readNote").addEventListener("click", async () => {
    const text = view.querySelector("#noteText").value.trim();
    const status = view.querySelector("#noteStatus");
    if (!text) return (status.textContent = "Write or record a note first.");
    const btn = view.querySelector("#readNote");
    btn.disabled = true;
    status.textContent = "Reading the note…";
    try {
      const result = await api("/api/parse", { method: "POST", body: JSON.stringify({ text, customer: p.customer, items: p.items.map(({ id, label, type, material, ...rest }) => ({ id, label, type, material, ...Object.fromEntries(SIZE_KEYS.map((k) => [k, rest[k]])) })) }) });
      const short = `Note: ${text.slice(0, 70)}${text.length > 70 ? "…" : ""}`;
      const changed = applyOperations(p, result, short);
      p.notes.push({ at: new Date().toISOString(), text, questions: result.questions, afterQuote: lastQuote(p)?.n || null });
      snapshot(p, short);
      save();
      viewProject(p.id);
      toast(`${changed} item${changed === 1 ? "" : "s"} updated from the note.`);
    } catch (e) {
      btn.disabled = false;
      status.textContent = "";
      toast(e.message, true);
    }
  });
  if (!local) bindMic();

  const blocked = (what) => {
    const n = openItems(p).length;
    if (!n) return false;
    toast(`Blocked: ${n} yellow item${n > 1 ? "s are" : " is"} still open. Price ${n > 1 ? "them" : "it"} by hand first.`, true);
    logEvent(`${what} blocked`, `${p.number}: ${n} yellow item(s) still open.`);
    return true;
  };
  view.querySelector("#sendQuote")?.addEventListener("click", () => {
    if (blocked("Quote")) return;
    const n = p.quotes.length + 1;
    const q = { n, sentAt: new Date().toISOString(), validUntil: addDays(policy().quoteValidDays), items: copy(p.items), netCents: totals(projectLines(p)).netCents };
    p.quotes.push(q);
    snapshot(p, `Quote v${n} sent`);
    save();
    viewProject(p.id);
    printQuote(p, q);
  });
  view.querySelector("#reprintQuote")?.addEventListener("click", () => printQuote(p, lastQuote(p)));
  view.querySelector("#invoice").addEventListener("click", async () => {
    if (!lastQuote(p)) return toast("Send the quote first. The invoice is the quote plus every change after it.", true);
    if (blocked("Invoice")) return;
    if (!(await ask("Create the invoice: quote plus every change since? You can still edit it afterwards.", "Create invoice"))) return;
    const n = store.projects.filter((x) => x.invoice).length + 1;
    p.invoice = { number: `R-2026-${String(n).padStart(3, "0")}`, date: today(), quoteN: lastQuote(p).n, items: copy(p.items) };
    snapshot(p, `Invoice ${p.invoice.number} created`);
    save();
    viewProject(p.id);
  });
}

function bindMic() {
  const btn = view.querySelector("#mic");
  const label = btn.querySelector("[data-mic-label]");
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec) {
    btn.disabled = true;
    btn.title = "Voice input needs Chrome or Edge. Typing works everywhere.";
    return;
  }
  let rec = null;
  btn.addEventListener("click", () => {
    if (rec) return rec.stop();
    rec = new Rec();
    rec.lang = "en-GB";
    rec.continuous = true;
    rec.interimResults = true;
    const box = view.querySelector("#noteText");
    const start = box.value ? box.value.trimEnd() + " " : "";
    rec.onresult = (e) => (box.value = start + Array.from(e.results).map((r) => r[0].transcript).join(" "));
    rec.onerror = (e) => toast(`Voice input stopped: ${e.error}`, true);
    rec.onend = () => { rec = null; btn.classList.remove("on"); label.textContent = "Record"; };
    rec.start();
    btn.classList.add("on");
    label.textContent = "Stop";
  });
}

// ---------- Invoice ----------
// The invoice is a document: the accepted quote, then every change after it, then the total.
function invoiceParts(p) {
  const inv = p.invoice;
  const q = p.quotes.find((x) => x.n === inv.quoteN) || lastQuote(p);
  const changes = changesSince(q.items, inv.items);
  const r = reconcile(q.items, inv.items);
  return { inv, q, changes, r, t: totals(inv.items.flatMap((i) => i.lines)) };
}
function invoiceDocHtml(p) {
  const { q, changes, r, t } = invoiceParts(p);
  const itemRow = (i) => `<tr><td>${esc(i.label || i.type)}${describeItem(i)}</td><td class="num">${eur(totals(i.lines).netCents)}</td></tr>`;
  return `
    <h3>1. Accepted quote v${q.n}, sent ${day(q.sentAt)}</h3>
    <table><tbody>${q.items.map(itemRow).join("")}<tr class="sum"><td>Quote v${q.n}, net</td><td class="num">${eur(r.quoteNet)}</td></tr></tbody></table>
    <h3>2. Changes after the quote</h3>
    ${changes.length ? `<table><tbody>${changes.map((c) => `<tr><td><strong>${c.kind === "added" ? "Added" : c.kind === "removed" ? "Removed" : "Changed"}:</strong> ${esc(c.label)}${c.at ? ` <span class="src">(${day(c.at)})</span>` : ""}${c.why ? `<div class="src">${esc(c.why)}</div>` : ""}${c.kind === "changed" ? `<div class="src">was ${eur(c.beforeCents)}, now ${eur(c.afterCents)}</div>` : ""}</td><td class="num">${signed(c.deltaCents)}</td></tr>`).join("")}<tr class="sum"><td>Changes, net</td><td class="num">${signed(r.changeNet)}</td></tr></tbody></table>` : `<p>No changes after the quote.</p>`}
    <h3>3. Total</h3>
    ${totalsHtml(t)}
    <p class="${r.agrees ? "ok" : "bad"} reconcile">${icon(r.agrees ? "check" : "alert", 16)}${r.agrees ? "Checked: quote + changes = invoice net, to the cent." : "Warning: quote + changes does not match the invoice. Do not send."}</p>`;
}
function describeItem(i) {
  const r = RECIPES[i.type];
  return r ? ` <span class="src">(${r.needs.filter((k) => i[k]).map((k) => `${k} ${i[k]}`).join(", ")}, ${esc(materialName(i.material))})</span>` : "";
}
function viewInvoice(p, editing = false) {
  const { inv } = invoiceParts(p);
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head">
      <div>${crumb}<h1>Invoice ${esc(inv.number)}</h1><p class="sub">${esc(p.title)} &nbsp;${esc(p.customer)} &nbsp;<span class="mono">${esc(p.number)}</span></p></div>
      <div class="actions"><button id="back">Remove invoice</button><button id="edit">${editing ? "Done editing" : "Edit lines"}</button><button id="pdf" class="primary">Invoice PDF</button></div>
    </div>
    ${stepperHtml(p)}
    <div class="page-body">
    <div class="row" style="margin-bottom:18px"><label class="field">Invoice date<input type="date" id="invDate" value="${esc(inv.date)}" /></label></div>
    ${editing
      ? `<div class="card"><p class="src" style="margin-bottom:14px">Edits here change the invoice only. Every difference to the quote appears under “Changes after the quote”.</p>${inv.items.map((i) => `<div class="item" data-item="${i.id}"><div class="item-head"><span class="title">${esc(i.label || i.type)}</span><span class="num">${eur(totals(i.lines).netCents)}</span></div><div class="item-body"><table class="lines">${LINE_HEAD}<tbody>${lineRows(i.lines, "data-line")}</tbody></table><div class="row add-row">${addRowHtml()}</div></div></div>`).join("")}</div>`
      : `<div class="card doc crop">${invoiceDocHtml(p)}</div>`}
    </div>`;
  if (editing) bindLines(view, inv.items, () => { save(); viewInvoice(p, true); });
  view.querySelector("#edit").addEventListener("click", () => viewInvoice(p, !editing));
  view.querySelector("#invDate").addEventListener("change", (e) => { inv.date = e.target.value; save(); });
  view.querySelector("#pdf").addEventListener("click", () => printInvoice(p));
  view.querySelector("#back").addEventListener("click", async () => {
    if (!(await ask("Remove this invoice and go back to the project? It can be created again.", "Remove invoice", true))) return;
    snapshot(p, `Invoice ${inv.number} removed`);
    p.invoice = null;
    save();
    viewProject(p.id);
  });
}

// ---------- printable quote / invoice (saved as PDF from the print dialog) ----------
function docHead(kind, number, rows, p) {
  return `<div class="doc-head"><div><div class="company">${COMPANY}</div><div>Carpentry and fit-out · Nuremberg</div></div>
      <div style="text-align:right">${kind} ${esc(number)}<br />${rows.join("<br />")}</div></div>
    <div style="margin-bottom:10mm">To: ${esc(p.customer)}<br />Project: ${esc(p.title)} (${esc(p.number)})</div>
    <h1>${kind}</h1>`;
}
function printQuote(p, q) {
  let pos = 0;
  document.getElementById("print").innerHTML = `
    ${docHead("Quote", `${p.number}-v${q.n}`, [`Date: ${q.sentAt.slice(0, 10)}`, `Valid until: ${q.validUntil}`], p)}
    <table><thead><tr><th>Pos.</th><th>Description</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price</th><th class="num">Total</th></tr></thead><tbody>
      ${q.items.map((i) => `<tr class="group"><td colspan="6">${esc(i.label || i.type)}${describeItem(i)}</td></tr>
        ${i.lines.map((l) => `<tr><td>${++pos}</td><td>${esc(l.description)}</td><td class="num">${l.qty}</td><td>${esc(l.unit)}</td><td class="num">${money.format(Number(l.unitNet))}</td><td class="num">${eur(lineCents(l))}</td></tr>`).join("")}`).join("")}
    </tbody></table>
    ${totalsHtml(totals(q.items.flatMap((i) => i.lines)))}
    <div class="doc-foot">This quote is valid until ${q.validUntil}. Changes requested after this quote are recorded and invoiced separately. Prices in EUR. ${COMPANY} is a fictional company used for this demo.</div>`;
  showDocument(`Quote ${p.number}-v${q.n}`);
}
function printInvoice(p) {
  const { inv } = invoiceParts(p);
  document.getElementById("print").innerHTML = `
    ${docHead("Invoice", inv.number, [`Date: ${inv.date}`, `Payable by: ${new Date(new Date(inv.date).getTime() + policy().paymentDays * 864e5).toISOString().slice(0, 10)}`], p)}
    ${invoiceDocHtml(p)}
    <div class="doc-foot">Payable within ${policy().paymentDays} days without deduction. Prices in EUR. ${COMPANY} is a fictional company used for this demo.</div>`;
  showDocument(`Invoice ${inv.number}`);
}

// ---------- Materials ----------
const KIND_NAMES = { solid: "Solid wood", board: "Boards", back: "Back panels", metal: "Metal", edge: "Edge banding", hardware: "Hardware", finish: "Finish", other: "Other" };
let matQuery = "";
let matKind = "all";
function viewMaterials() {
  const kinds = [...new Set(store.materials.map((m) => m.kind || "other"))];
  if (matKind !== "all" && !kinds.includes(matKind)) matKind = "all";
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head"><div><h1>Materials</h1><p class="sub">Shop prices including 19% VAT, as listed by the supplier. Quotes use the net price plus your markup from Policy. Changes apply to items priced from now on; sent quotes never change.</p></div>
      <div class="actions"><button id="addMat">${icon("plus", 16)}Add material</button></div></div>
    <div class="page-body">
      <div class="tools">
        <label class="search">${icon("search", 16)}<input id="matSearch" type="search" aria-label="Search materials" autocomplete="off" placeholder="Search name or supplier…" value="${esc(matQuery)}" /></label>
        <div class="chips" role="group" aria-label="Kind of material">${["all", ...kinds].map((k) => `<button class="chip" type="button" data-kind="${esc(k)}" aria-pressed="${k === matKind}">${k === "all" ? "All" : esc(KIND_NAMES[k] || k)}</button>`).join("")}</div>
        <span class="count" id="matCount" aria-live="polite"></span>
      </div>
      <div class="table-wrap"><table class="mat"><thead><tr><th>ID</th><th>Material</th><th>Unit</th><th class="num">Price incl. VAT</th><th class="num">Net</th><th>Supplier and source</th><th>Date</th></tr></thead><tbody id="matRows"></tbody></table></div>
    </div>`;
  const rows = view.querySelector("#matRows");
  const draw = () => {
    const needle = matQuery.trim().toLowerCase();
    const shown = store.materials
      .map((m, n) => [m, n])
      .filter(([m]) => (matKind === "all" || (m.kind || "other") === matKind) && (!needle || `${m.id} ${m.name} ${m.supplier} ${m.listing}`.toLowerCase().includes(needle)));
    view.querySelector("#matCount").textContent = `${shown.length} of ${plural(store.materials.length, "material")}`;
    rows.innerHTML = shown.length
      ? shown.map(([m, n]) => `<tr>
        <td class="mono muted">${esc(m.id)}</td>
        <td><input class="wide" data-m="${n}" data-f="name" aria-label="Name of ${esc(m.id)}" value="${esc(m.name)}" /></td>
        <td><input data-m="${n}" data-f="unit" aria-label="Unit of ${esc(m.id)}" value="${esc(m.unit)}" size="4" /></td>
        <td class="num"><input class="num" type="number" step="0.01" min="0" inputmode="decimal" data-m="${n}" data-f="grossPrice" aria-label="Price of ${esc(m.id)} including VAT" value="${m.grossPrice}" /></td>
        <td class="num">${money.format(Number(m.grossPrice) / (1 + VAT_RATE))}</td>
        <td><span class="src">${m.source ? `<a href="${esc(m.source)}" target="_blank" rel="noopener">${esc(m.supplier)}</a>` : esc(m.supplier)}${m.listing ? `<br />${esc(m.listing)}` : ""}</span></td>
        <td><input type="date" data-m="${n}" data-f="date" aria-label="Price date of ${esc(m.id)}" value="${esc(m.date)}" /></td></tr>`).join("")
      : `<tr><td colspan="7" class="empty">No material matches this search. Clear the search or choose “All”.</td></tr>`;
    rows.querySelectorAll("[data-m]").forEach((el) => el.addEventListener("change", () => {
      const m = store.materials[Number(el.dataset.m)];
      m[el.dataset.f] = el.dataset.f === "grossPrice" ? Number(el.value) || 0 : el.value;
      if (el.dataset.f === "grossPrice") { m.supplier = m.supplier.replace(/ \(edited\)$/, "") + " (edited)"; m.date = today(); }
      save();
      draw();
    }));
  };
  draw();
  view.querySelector("#matSearch").addEventListener("input", (e) => { matQuery = e.target.value; draw(); });
  view.querySelectorAll("[data-kind]").forEach((el) => el.addEventListener("click", () => {
    matKind = el.dataset.kind;
    view.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", String(b === el)));
    draw();
  }));
  view.querySelector("#addMat").addEventListener("click", () => {
    store.materials.push({ id: `M${String(store.materials.length + 1).padStart(2, "0")}`, name: "New material", unit: "pcs", grossPrice: 0, kind: "other", supplier: "Entered by hand", listing: "", source: "", date: today() });
    save();
    matQuery = "";
    matKind = "all";
    viewMaterials();
    view.querySelector("#matRows tr:last-child input")?.focus();
  });
}

// ---------- Labour ----------
// The same three jobs the confirmed cases use, priced with the catalogue and rates as they are now.
const EXAMPLES = [
  { key: "table", label: "Oak dining table", size: "180 × 90 × 75 cm", item: { type: "table", length: 180, width: 90, height: 75, material: "M01" } },
  { key: "bookcase", label: "White bookcase, 5 shelves", size: "80 × 30 × 200 cm", item: { type: "bookcase", width: 80, depth: 30, height: 200, shelves: 5, material: "M04" } },
  { key: "wall_shelf", label: "Beech wall shelf", size: "100 × 25 cm", item: { type: "wall_shelf", length: 100, depth: 25, material: "M02" } },
];
const priceExample = (ex) => {
  const r = priceItem(ex.item, data());
  return { ...r, split: kindSplit(r.lines), net: totals(r.lines).netCents };
};
function effectHtml() {
  const priced = EXAMPLES.map((ex) => ({ ex, ...priceExample(ex) }));
  const max = Math.max(1, ...priced.map((x) => x.net));
  return priced
    .map(({ ex, status, reasons, split, net }) => `<div class="ex">
      <div class="ex-top"><span><b>${ex.label}</b> <span class="src">${ex.size}</span></span><span class="net">${status === "green" ? eur(net) : "no price"}</span></div>
      ${status === "green"
        ? `<div class="split" role="img" aria-label="Materials ${eur(split.material)}, labour ${eur(split.labour)}"><i class="mat" style="width:${(split.material / max) * 100}%"></i><i class="lab" style="width:${(split.labour / max) * 100}%"></i></div>
           <div class="ex-foot"><span>Materials ${eur(split.material)}</span><span>Labour ${eur(split.labour)}</span></div>`
        : `<p class="src">${reasons.map(esc).join(" ")}</p>`}
    </div>`)
    .join("");
}
const rateMax = (rate) => Math.max(150, Math.ceil(Number(rate) / 50) * 50);
function viewLabour() {
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head"><div><h1>Labour rates</h1><p class="sub">Your firm's own hourly rates, net. The starting values are placeholders chosen by the team; set your real rates here.</p></div>
      <div class="actions"><button id="addLab">${icon("plus", 16)}Add rate</button></div></div>
    <div class="page-body"><div class="labour">
      <div class="rates crop">
        ${store.labour.map((l, n) => {
          const start = LABOUR.find((x) => x.id === l.id);
          const max = rateMax(l.rate);
          return `<div class="rate" data-rate="${n}">
            <div class="rate-head"><span class="mono">${esc(l.id)}</span><input data-l="${n}" data-f="name" aria-label="Kind of work for ${esc(l.id)}" autocomplete="off" value="${esc(l.name)}" /><span class="rate-val"><b data-out>${Number(l.rate).toFixed(2)}</b>EUR per hour</span></div>
            <div class="rate-slide"><input type="range" min="0" max="${max}" step="0.5" data-l="${n}" data-f="rate" aria-label="${esc(l.name)}: EUR per hour, net" value="${l.rate}" style="--fill:${(Number(l.rate) / max) * 100}%" />
              <input type="number" min="0" step="0.5" inputmode="decimal" data-l="${n}" data-f="rate" aria-label="${esc(l.name)}: exact rate" value="${l.rate}" /></div>
            <div class="rate-foot"><span>${start ? `Starting value ${money.format(start.rate)}` : "Added by hand"}</span><span data-reset-slot>${start && Number(start.rate) !== Number(l.rate) ? `<button class="link" type="button" data-reset-rate="${n}">Back to ${money.format(start.rate)}</button>` : ""}</span></div>
          </div>`;
        }).join("")}
      </div>
      <aside class="effect crop" aria-label="What these rates do to a quote">
        <h2>What these rates do to a quote</h2>
        <p>Three worked examples, priced with the catalogue and the rates as they are now. Move a slider and watch the labour share.</p>
        <div id="effect" aria-live="off">${effectHtml()}</div>
        <div class="legend" style="margin-top:14px"><span>Materials</span><span class="lab">Labour</span></div>
      </aside>
    </div></div>`;
  const setRate = (n, value, from) => {
    const l = store.labour[n];
    l.rate = Math.max(0, Number(value) || 0);
    const row = view.querySelector(`[data-rate="${n}"]`);
    const range = row.querySelector('input[type="range"]');
    const exact = row.querySelector('input[type="number"]');
    const max = Math.max(Number(range.max), rateMax(l.rate));
    range.max = max;
    if (from !== range) range.value = l.rate;
    if (from !== exact) exact.value = l.rate;
    range.style.setProperty("--fill", `${(l.rate / max) * 100}%`);
    row.querySelector("[data-out]").textContent = l.rate.toFixed(2);
    view.querySelector("#effect").innerHTML = effectHtml();
  };
  view.querySelectorAll('[data-f="rate"]').forEach((el) => {
    el.addEventListener("input", () => setRate(Number(el.dataset.l), el.value, el));
    el.addEventListener("change", () => {
      save();
      viewLabour();
      // The page was redrawn: put the focus back so arrow keys keep moving the same slider.
      view.querySelector(`[data-rate="${el.dataset.l}"] input[type="${el.type}"]`)?.focus();
    });
  });
  view.querySelectorAll('[data-f="name"]').forEach((el) => el.addEventListener("change", () => {
    store.labour[Number(el.dataset.l)].name = el.value;
    save();
  }));
  view.querySelectorAll("[data-reset-rate]").forEach((el) => el.addEventListener("click", () => {
    const l = store.labour[Number(el.dataset.resetRate)];
    l.rate = LABOUR.find((x) => x.id === l.id).rate;
    save();
    viewLabour();
  }));
  view.querySelector("#addLab").addEventListener("click", () => {
    store.labour.push({ id: `L${store.labour.length + 1}`, name: "New kind of work", rate: 0 });
    save();
    viewLabour();
    view.querySelector(".rate:last-child .rate-head input")?.select();
  });
}

// ---------- Policy ----------
const POLICY_FIELDS = [
  ["wastePct", "Cutting waste on panels and edge banding", "%", "1"],
  ["oilLitresPerM2", "Oil used per m² of solid wood (both faces, two coats)", "litres", "0.01"],
  ["materialMarkupPct", "Markup on material cost", "%", "1"],
  ["quoteValidDays", "Quotes are valid for", "days", "1"],
  ["paymentDays", "Invoices are payable within", "days", "1"],
];
function viewPolicy() {
  const pol = policy();
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head"><div><h1>Policy</h1><p class="sub">The firm's own rules. Quick Quotes applies them to items priced from now on. Sent quotes and invoices never change.</p></div>
      <div class="actions"><button id="resetPolicy">Back to starting values</button></div></div>
    <div class="page-body">
      <div class="policy crop">
        ${POLICY_FIELDS.map(([k, label, unit, step]) => `<label class="policy-row"><span>${esc(label)}</span><input type="number" min="0" step="${step}" inputmode="decimal" data-p="${k}" value="${pol[k]}" /><span class="muted">${unit}</span><span class="src">${Number(pol[k]) === Number(POLICY[k]) ? "starting value" : `changed (start: ${POLICY[k]})`}</span></label>`).join("")}
      </div>
      <p class="src policy-note">Discounts are not set by notes or by the AI. A customer asking for a discount in a note changes nothing; the guard log records it.</p>
    </div>`;
  view.querySelectorAll("[data-p]").forEach((el) => el.addEventListener("change", () => {
    store.policy = { ...policy(), [el.dataset.p]: Math.max(0, Number(el.value) || 0) };
    save();
    viewPolicy();
  }));
  view.querySelector("#resetPolicy").addEventListener("click", () => {
    store.policy = { ...POLICY };
    save();
    viewPolicy();
  });
}

// ---------- Recipes ----------
function viewRecipes() {
  const pol = policy();
  const article = ([key, r]) => {
    const ex = EXAMPLES.find((x) => x.key === key);
    const priced = ex ? priceExample(ex) : null;
    return `<article class="recipe">
      <figure class="figure crop">${recipeArt(key)}<figcaption>Workshop sketch, not to scale. Blue marks are the sizes a note must give.</figcaption></figure>
      <div class="recipe-text">
        <h2>${esc(r.label)} <span class="pill green">Green: priced by code</span></h2>
        <p class="lead">${esc(r.plan)}</p>
        <dl class="facts">
          <dt>Sizes it needs</dt><dd>${r.needs.map((k) => (k === "shelves" ? "number of shelves" : `${k} in cm`)).join(", ")}</dd>
          <dt>Can be built from</dt><dd>${r.materials.map(materialName).map(esc).join(", ")}</dd>
          <dt>From your Policy</dt><dd>${pol.wastePct}% cutting waste on panels and edge banding; ${pol.oilLitresPerM2} l oil per m² of solid wood; ${pol.materialMarkupPct}% markup on materials. Boards get edge banding, solid wood gets oil.</dd>
          <dt>Internal name</dt><dd class="mono">${esc(key)}</dd>
        </dl>
        ${priced ? `<details class="worked">
          <summary><span><b>Worked example:</b> ${ex.label}, ${ex.size}<span class="hint">Show the ${priced.lines.length} lines</span></span><span class="net">${priced.status === "green" ? `${eur(priced.net)} net` : "no price"}</span></summary>
          ${priced.status === "green"
            ? `<table><thead><tr><th>Line</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price (net)</th><th class="num">Total</th></tr></thead><tbody>${priced.lines.map((l) => `<tr><td>${esc(l.description)}<div class="src">${esc(l.source)}</div></td><td class="num">${l.qty}</td><td>${esc(l.unit)}</td><td class="num">${money.format(Number(l.unitNet))}</td><td class="num">${eur(lineCents(l))}</td></tr>`).join("")}</tbody></table>`
            : `<p class="src" style="padding:12px 16px">${priced.reasons.map(esc).join(" ")}</p>`}
        </details>` : ""}
      </div>
    </article>`;
  };
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head"><div><h1>Recipes</h1><p class="sub">How Quick Quotes turns a known object into parts, hardware and hours. Anything without a recipe becomes a yellow item for a person to price.</p></div></div>
    <div class="recipes">
      ${Object.entries(RECIPES).map(article).join("")}
      <article class="recipe">
        <figure class="figure crop">${recipeArt("by_hand")}<figcaption>No recipe, so no sizes to mark and nothing to calculate.</figcaption></figure>
        <div class="recipe-text">
          <h2>Anything else <span class="pill yellow">Yellow: a person prices it</span></h2>
          <p class="lead">A curved reception desk, a built-in wardrobe, anything unusual: there is no recipe, so nothing is guessed. The item turns yellow. A person adds the material and labour lines from the same catalogue and confirms them.</p>
          <dl class="facts">
            <dt>Also yellow</dt><dd>A known object with a missing size, no material, or a material without a price.</dd>
            <dt>What it blocks</dt><dd>The quote and the invoice cannot go out while a yellow item is open. Each blocked attempt is written to the guard log.</dd>
          </dl>
        </div>
      </article>
    </div>`;
}

// ---------- Checks ----------
// The six checks of checks/all.mjs, in the order they run. "key" is the name each one prints.
const CHECKS = [
  { key: "Self-test", why: "Proves the checks can still fail: a helper that gives no answers must be caught, and known filler must be flagged." },
  { key: "Real cases", why: "Prices every case in <code>cases/cases.json</code> again and compares it with the answer a person confirmed." },
  { key: "Confirmed answers", why: "Compares the cases with the last saved version, so a right answer cannot be edited or deleted quietly." },
  { key: "Slop scan", why: "Reads every file a customer could see for filler text, template leftovers and unfinished markers." },
  { key: "AI guards", why: "The form the AI fills in has no money field, an answer with a price is rejected, and personal data is masked first." },
  { key: "Invoice", why: "Quote plus every change equals the invoice, to the cent, and every change is listed." },
];
// Reads the report of checks/all.mjs: one line per check, problems indented below it.
function parseReport(output) {
  const found = {};
  let current = null;
  for (const line of String(output || "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (/^\s/.test(line)) { current?.problems.push(line.trim()); continue; }
    const m = line.match(/^([^:]+):\s*(.*)$/);
    current = m && m[1] !== "RESULT" ? (found[m[1]] = { head: m[2], problems: [] }) : null;
  }
  return found;
}
const eventPill = (kind) => (/blocked|rejected/i.test(kind) ? "red" : /ignored/i.test(kind) ? "yellow" : "manual");
let checkRun = 0;
async function viewChecks() {
  const run = ++checkRun;
  if (!local) store.events = (await api("/api/store").catch(() => store)).events || [];
  if (run !== checkRun || !location.hash.startsWith("#/checks")) return;
  const events = (store.events || []).slice(0, 30);
  view.innerHTML = `
    ${localBanner()}
    <div class="page-head"><div><h1>Checks</h1><p class="sub">The guard rail around the AI. The same checks run on every change before anything goes live.</p></div></div>
    <div class="roles">
      <div class="role"><span class="glyph">${icon("spark")}</span><div><b>The AI reads</b><span>It turns a note into a form: object, sizes, material. The form has no field for money.</span></div></div>
      <div class="role"><span class="glyph">${icon("code")}</span><div><b>The code calculates</b><span>Every price comes from the catalogue, the labour rates and the recipes.</span></div></div>
      <div class="role"><span class="glyph">${icon("person")}</span><div><b>A person approves</b><span>Yellow items wait for a person. Nothing is sent while one is open.</span></div></div>
    </div>
    <div class="page-body">
      <div class="gate crop" id="gate">
        <span class="badge" id="gateBadge">${icon(local ? "cloud" : "clock", 26)}</span>
        <div><h2 id="checkHead">${local ? "The checks run on the local server and in the GitHub pipeline" : "Running the checks…"}</h2><p id="gateSub">${local ? "This browser-only copy was published only because every check passed in the pipeline." : "Six checks, one after the other."}</p></div>
        ${local ? "" : `<div class="actions"><button id="rerun">${icon("reset", 16)}Run again</button></div>`}
      </div>
      <ol class="pipe" id="pipe">
        ${CHECKS.map((c, n) => `<li data-check="${n}"><span class="node">${icon("shield", 18)}</span><h3>${c.key}</h3><p class="result" data-result></p><p class="why">${c.why}</p></li>`).join("")}
      </ol>
      <div class="section-title"><h2>Where the checks run</h2></div>
      <div class="where">
        <div><h3>${icon("hook", 18)}While Claude Code edits</h3><p>A hook runs every check after each file edit, and again before Claude may say it is finished. A red check sends it back to work.</p></div>
        <div><h3>${icon("code", 18)}On the laptop</h3><p><code>node checks/all.mjs</code> runs the same six checks. This page runs it for you.</p></div>
        <div><h3>${icon("cloud", 18)}On every push</h3><p>The GitHub pipeline runs the checks first. Only a version that passes is published.</p>
          <div class="flow"><span>Checks</span>${icon("next", 14)}<span>Is the site switched on?</span>${icon("next", 14)}<span>Go live</span></div></div>
      </div>
      <div class="section-title"><h2>Guard log</h2><span class="src">What was masked, ignored or blocked while the app was used</span></div>
      ${events.length
        ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>What</th><th>Detail</th></tr></thead><tbody>${events.map((e) => `<tr><td class="src" style="white-space:nowrap">${when(e.at)}</td><td><span class="pill ${eventPill(e.kind)}">${esc(e.kind)}</span></td><td>${esc(e.detail)}</td></tr>`).join("")}</tbody></table></div>`
        : `<div class="table-wrap"><p class="empty">Nothing blocked or masked yet. Send a quote with a yellow item and it shows up here.</p></div>`}
      ${local ? "" : `<details class="raw"><summary>Raw output of <span class="mono">node checks/all.mjs</span></summary><pre class="out" id="checkOut"></pre></details>`}
    </div>`;
  if (local) return;
  view.querySelector("#rerun").addEventListener("click", viewChecks);
  const items = [...view.querySelectorAll("#pipe li")];
  items[0].classList.add("run");
  const head = view.querySelector("#checkHead");
  const sub = view.querySelector("#gateSub");
  const badge = view.querySelector("#gateBadge");
  let r;
  try {
    r = await api("/api/checks");
  } catch (e) {
    if (run !== checkRun || !head.isConnected) return;
    items[0].classList.remove("run");
    view.querySelector("#gate").classList.add("fail");
    badge.innerHTML = icon("x", 26);
    head.textContent = "The checks could not run";
    sub.textContent = e.message;
    return;
  }
  if (run !== checkRun || !head.isConnected) return;
  view.querySelector("#checkOut").textContent = r.output;
  const found = parseReport(r.output);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The results arrive together; they are shown one by one in the order the checks ran.
  for (const [n, li] of items.entries()) {
    const res = found[CHECKS[n].key];
    const failed = !res || res.problems.length > 0 || /FAILED|CRASHED|CHANGED/.test(res.head);
    li.classList.add("run");
    if (!reduced) await new Promise((ok) => setTimeout(ok, 170));
    if (run !== checkRun || !head.isConnected) return;
    li.classList.remove("run");
    li.classList.add(failed ? "fail" : "pass");
    li.querySelector(".node").innerHTML = icon(failed ? "x" : "check", 18);
    li.querySelector("[data-result]").textContent = res ? res.head : "did not report";
    if (res?.problems.length) li.insertAdjacentHTML("beforeend", `<ul class="problems">${res.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`);
  }
  view.querySelector("#gate").classList.add(r.ok ? "pass" : "fail");
  badge.innerHTML = icon(r.ok ? "unlock" : "lock", 26);
  head.innerHTML = r.ok ? `<span class="ok">All checks passed</span>` : `<span class="bad">Checks failed</span>`;
  sub.textContent = r.ok ? "The gate is open: this version may go live." : "The gate stays shut: this version cannot go live until every check is green.";
}

// ---------- shell: rail and presentation ----------
// True when the data is not what a fresh start gives: the demo totals only hold from clean data.
const demoDataChanged = () =>
  store.projects.length > 0 || JSON.stringify([store.materials, store.labour, policy()]) !== JSON.stringify([MATERIALS, LABOUR, POLICY]);
// askFirst is false only for the automatic demo, which announces the reset with a countdown instead.
async function resetDemoData(askFirst = true) {
  if (askFirst && !(await ask("Reset the demo data? Every project, the guard log and all edited prices and rates go back to the starting values.", "Reset the data", true))) return false;
  try {
    store = local ? seed() : await api("/api/reset", { method: "POST" });
    store.policy = { ...POLICY, ...(store.policy || {}) };
    if (local) save();
    toast("Demo data reset to the starting values.");
    if (location.hash === "#/projects") route();
    else location.hash = "#/projects";
    return true;
  } catch (e) {
    toast(`Not reset: ${e.message}`, true);
    return false;
  }
}
function focusNewProject() {
  const go = () => view.querySelector('#new [name="customer"]')?.focus();
  if (location.hash === "#/projects" || !location.hash) return go();
  location.hash = "#/projects";
  setTimeout(go, 50);
}

// ---------- start ----------
(async () => {
  if (isPresenterWindow()) return renderPresenter();
  paintIcons();
  try {
    store = await api("/api/store");
  } catch {
    local = true;
    try {
      store = JSON.parse(localStorage.getItem(LOCAL_KEY)) || seed();
    } catch {
      store = seed();
    }
  }
  store.policy = { ...POLICY, ...(store.policy || {}) };
  const mode = document.getElementById("mode");
  mode.textContent = local ? "Browser only" : "Local server";
  mode.title = local ? "Data is saved in this browser. Reading notes needs the local server." : "Data is saved in data/store.json. Notes are read through the local server.";
  mode.classList.toggle("offline", local);
  present = initPresent({ demoDataChanged, resetDemoData });
  document.getElementById("presentBtn").addEventListener("click", present.startDeck);
  document.getElementById("railPresent").addEventListener("click", present.startDeck);
  document.getElementById("railDemo").addEventListener("click", present.startDemo);
  document.getElementById("railReset").addEventListener("click", () => resetDemoData());
  document.getElementById("railNew").addEventListener("click", focusNewProject);
  route();
})();

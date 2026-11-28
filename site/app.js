import { RECIPES, priceItem, totals, lineCents, materialNet, changesSince, reconcile } from "./quote.js";
import { VAT_RATE, MATERIALS, LABOUR, POLICY } from "./data.js";

// ---------- state and saving ----------
// With the local server: data lives in data/store.json and notes are read by Claude.
// Without it (for example the GitHub Pages copy): data lives in this browser, notes are typed in as items by hand.
let store = null;
let local = false;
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

// ---------- routing ----------
function route() {
  if (!store) return;
  store.projects.forEach((p) => { p.quotes ||= []; p.versions ||= []; p.notes ||= []; });
  const [, page, id] = (location.hash || "#/projects").split("/");
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === (page === "project" ? "projects" : page)));
  const pages = { projects: viewProjects, project: () => viewProject(id), materials: viewMaterials, labour: viewLabour, policy: viewPolicy, recipes: viewRecipes, checks: viewChecks };
  (pages[page] || viewProjects)();
  view.focus();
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
  return `Quote v${q.n} sent${n ? ` · ${n} change${n > 1 ? "s" : ""} since` : ""}`;
}
function viewProjects() {
  const rows = store.projects
    .slice()
    .reverse()
    .map((p) => {
      const t = totals(projectLines(p));
      return `<tr class="clickable" data-open="${p.id}"><td>${esc(p.number)}</td><td>${esc(p.customer)}</td><td>${esc(p.title)}</td><td>${p.items.length}</td><td><span class="pill grey">${esc(projectStatus(p))}</span>${openItems(p).length ? ` <span class="pill yellow">${openItems(p).length} open</span>` : ""}</td><td class="num">${eur(t.netCents)}</td></tr>`;
    })
    .join("");
  view.innerHTML = `
    ${localBanner()}
    <div class="bar"><div><h1>Projects</h1><p class="sub">Every enquiry becomes a project: send the quote, record changes on site, then invoice quote plus changes.</p></div></div>
    <div class="card">
      <h2>New project</h2>
      <form id="new" class="row">
        <label class="field">Customer<input name="customer" required placeholder="Café Lindner" /></label>
        <label class="field">Project<input name="title" required placeholder="Shop fit-out, Nuremberg" size="32" /></label>
        <button class="primary" type="submit">Create project</button>
      </form>
    </div>
    <div class="card">${rows ? `<table><thead><tr><th>No.</th><th>Customer</th><th>Project</th><th>Items</th><th>Status</th><th class="num">Net now</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="empty">No projects yet. Create the first one above.</div>`}</div>`;
  view.querySelector("#new").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const p = { id: uid(), number: `P-2026-${String(store.projects.length + 1).padStart(3, "0")}`, customer: f.get("customer").trim(), title: f.get("title").trim(), created: new Date().toISOString(), notes: [], items: [], versions: [], quotes: [], invoice: null };
    store.projects.push(p);
    save();
    location.hash = `#/project/${p.id}`;
  });
  view.querySelectorAll("[data-open]").forEach((tr) => tr.addEventListener("click", () => (location.hash = `#/project/${tr.dataset.open}`)));
}

// ---------- Project page ----------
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
    <div class="bar">
      <div><h1>${esc(p.title)}</h1><p class="sub">${esc(p.number)} · ${esc(p.customer)} · ${esc(projectStatus(p))}</p></div>
      <div class="actions">${quoteButton}<button id="invoice" class="${q ? "primary" : ""}" ${!q ? "disabled title=\"Send the quote first\"" : ""}>Create invoice</button></div>
    </div>
    ${open.length ? `<p class="blocked">${open.length} yellow item${open.length > 1 ? "s" : ""} still open. Add the lines by hand and confirm them before you send anything.</p>` : ""}
    <div class="grid2">
      <section>
        <div class="card">
          <h2>Add a note</h2>
          <textarea id="noteText" ${local ? "disabled" : ""} placeholder="${local ? "Reading notes needs the local server. Use “Add item” instead." : "Dictate or type what the customer wants, e.g. an oak dining table 180 x 90 x 75 cm and a white bookcase 80 x 30 x 200 cm with 5 shelves."}"></textarea>
          <div class="row" style="margin-top:8px">
            <button id="mic" class="mic" type="button" ${local ? "disabled" : ""}>Record</button>
            <button id="readNote" class="primary" type="button" ${local ? "disabled" : ""}>Read note</button>
          </div>
          <p class="src" id="noteStatus" aria-live="polite"></p>
        </div>
        <div class="card">
          <h2>Notes</h2>
          ${p.notes.length ? p.notes.slice().reverse().map((n) => `<div class="note"><time>${when(n.at)}${n.afterQuote ? ` · after quote v${n.afterQuote}` : ""}</time>${esc(n.text)}${n.questions?.length ? `<ul class="questions">${n.questions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</div>`).join("") : `<p class="muted">No notes yet.</p>`}
        </div>
        <div class="card">
          <h2>History</h2>
          ${p.versions.length ? `<table><tbody>${p.versions.slice().reverse().map((v) => `<tr><td>v${v.n}</td><td>${esc(v.reason)}<div class="src">${when(v.at)}</div></td><td class="num">${eur(v.netCents)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">Every note, quote and invoice is recorded here.</p>`}
        </div>
      </section>
      <section>
        ${q ? changesCard(p, q, changes) : ""}
        <div class="card">
          <div class="bar" style="margin-bottom:12px"><h2 style="margin:0">Items${q ? " now" : ""}</h2>
            <form id="addItem" class="row">
              <select name="type" aria-label="Kind of item">${Object.entries(RECIPES).map(([k, r]) => `<option value="${k}">${esc(r.label)}</option>`).join("")}<option value="other">Something else</option></select>
              <input name="label" placeholder="Name, e.g. Oak table" aria-label="Item name" required />
              <button type="submit">Add item</button>
            </form>
          </div>
          ${p.items.length ? p.items.map((i) => itemHtml(i)).join("") : `<div class="empty">Add a note${local ? "" : " or an item"} and LiveQuote turns it into priced lines.</div>`}
          ${p.items.length ? totalsHtml(t) : ""}
        </div>
      </section>
    </div>`;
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
    .map((l, n) => `<tr><td><input class="wide" ${attr}="${n}" data-f="description" value="${esc(l.description)}" />${l.source ? `<div class="src">${esc(l.source)}</div>` : ""}</td>
      <td class="num"><input class="num" type="number" step="0.001" ${attr}="${n}" data-f="qty" value="${l.qty}" /></td><td>${esc(l.unit)}</td>
      <td class="num"><input class="num" type="number" step="0.01" ${attr}="${n}" data-f="unitNet" value="${Number(l.unitNet).toFixed(2)}" /></td>
      <td class="num">${eur(lineCents(l))}</td><td><button class="link danger" data-del="${n}" aria-label="Remove line">Remove</button></td></tr>`)
    .join("");
}
function itemHtml(i) {
  const recipe = RECIPES[i.type];
  const t = totals(i.lines);
  const sizes = recipe
    ? `<div class="sizes">${recipe.needs.map((k) => `<label class="field">${k}${k === "shelves" ? "" : " (cm)"}<input type="number" min="0" data-size="${k}" value="${i[k] ?? ""}" /></label>`).join("")}
       <label class="field">material<select data-material>${["", ...recipe.materials].map((m) => `<option value="${m}" ${m === (i.material || "") ? "selected" : ""}>${m ? esc(materialName(m)) : "choose"}</option>`).join("")}</select></label></div>`
    : "";
  return `<div class="item ${isOpen(i) ? "yellow" : ""}" data-item="${i.id}">
    <div class="item-head">${statusPill(i)}<span class="title">${esc(i.label || i.type)}</span><span class="num">${eur(t.netCents)}</span><button class="link danger" data-remove-item>Delete item</button></div>
    <div class="item-body">
      ${i.status === "yellow" ? `<div class="reasons"><strong>${i.confirmed ? "Priced by hand." : "LiveQuote cannot price this exactly."}</strong><ul>${i.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
      ${i.note ? `<p class="src">Customer note: ${esc(i.note)}</p>` : ""}
      ${sizes}
      ${i.lines.length ? `<table><thead><tr><th>Line</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price (net)</th><th class="num">Total</th><th></th></tr></thead><tbody>${lineRows(i.lines, "data-line")}</tbody></table>` : ""}
      <div class="row" style="margin-top:10px">
        <select data-add-material><option value="">Add material…</option>${store.materials.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select>
        <select data-add-labour><option value="">Add labour…</option>${store.labour.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}</select>
        <button data-add-free type="button">Add free line</button>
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
  view.querySelectorAll("[data-remove-item]").forEach((el) => el.addEventListener("click", () => {
    const i = itemOf(el);
    if (!confirm(`Delete "${i.label || i.type}" from this project?`)) return;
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
  view.querySelector("#invoice").addEventListener("click", () => {
    if (!lastQuote(p)) return toast("Send the quote first. The invoice is the quote plus every change after it.", true);
    if (blocked("Invoice")) return;
    if (!confirm("Create the invoice: quote plus every change since? You can still edit it afterwards.")) return;
    const n = store.projects.filter((x) => x.invoice).length + 1;
    p.invoice = { number: `R-2026-${String(n).padStart(3, "0")}`, date: today(), quoteN: lastQuote(p).n, items: copy(p.items) };
    snapshot(p, `Invoice ${p.invoice.number} created`);
    save();
    viewProject(p.id);
  });
}

function bindMic() {
  const btn = view.querySelector("#mic");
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
    rec.onend = () => { rec = null; btn.classList.remove("on"); btn.textContent = "Record"; };
    rec.start();
    btn.classList.add("on");
    btn.textContent = "Stop";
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
  const { inv, q, changes, r, t } = invoiceParts(p);
  const itemRow = (i) => `<tr><td>${esc(i.label || i.type)}${describeItem(i)}</td><td class="num">${eur(totals(i.lines).netCents)}</td></tr>`;
  return `
    <h3>1. Accepted quote v${q.n}, sent ${day(q.sentAt)}</h3>
    <table><tbody>${q.items.map(itemRow).join("")}<tr class="sum"><td>Quote v${q.n}, net</td><td class="num">${eur(r.quoteNet)}</td></tr></tbody></table>
    <h3>2. Changes after the quote</h3>
    ${changes.length ? `<table><tbody>${changes.map((c) => `<tr><td><strong>${c.kind === "added" ? "Added" : c.kind === "removed" ? "Removed" : "Changed"}:</strong> ${esc(c.label)}${c.at ? ` <span class="src">(${day(c.at)})</span>` : ""}${c.why ? `<div class="src">${esc(c.why)}</div>` : ""}${c.kind === "changed" ? `<div class="src">was ${eur(c.beforeCents)}, now ${eur(c.afterCents)}</div>` : ""}</td><td class="num">${signed(c.deltaCents)}</td></tr>`).join("")}<tr class="sum"><td>Changes, net</td><td class="num">${signed(r.changeNet)}</td></tr></tbody></table>` : `<p>No changes after the quote.</p>`}
    <h3>3. Total</h3>
    ${totalsHtml(t)}
    <p class="${r.agrees ? "ok" : "bad"} reconcile">${r.agrees ? "Checked: quote + changes = invoice net, to the cent." : "Warning: quote + changes does not match the invoice. Do not send."}</p>`;
}
function describeItem(i) {
  const r = RECIPES[i.type];
  return r ? ` <span class="src">(${r.needs.filter((k) => i[k]).map((k) => `${k} ${i[k]}`).join(", ")}, ${esc(materialName(i.material))})</span>` : "";
}
function viewInvoice(p, editing = false) {
  const { inv } = invoiceParts(p);
  view.innerHTML = `
    ${localBanner()}
    <div class="bar">
      <div><h1>Invoice ${esc(inv.number)}</h1><p class="sub">${esc(p.title)} · ${esc(p.customer)} · ${esc(p.number)}</p></div>
      <div class="actions"><button id="back">Remove invoice</button><button id="edit">${editing ? "Done editing" : "Edit lines"}</button><button id="pdf" class="primary">Invoice PDF</button></div>
    </div>
    <div class="row" style="margin-bottom:14px"><label class="field">Invoice date<input type="date" id="invDate" value="${esc(inv.date)}" /></label></div>
    ${editing
      ? `<div class="card"><p class="src">Edits here change the invoice only. Every difference to the quote appears under “Changes after the quote”.</p>${inv.items.map((i) => `<div class="item" data-item="${i.id}"><div class="item-head"><span class="title">${esc(i.label || i.type)}</span><span class="num">${eur(totals(i.lines).netCents)}</span></div><div class="item-body"><table><thead><tr><th>Line</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price (net)</th><th class="num">Total</th><th></th></tr></thead><tbody>${lineRows(i.lines, "data-line")}</tbody></table><div class="row" style="margin-top:10px"><select data-add-material><option value="">Add material…</option>${store.materials.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select><select data-add-labour><option value="">Add labour…</option>${store.labour.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}</select><button data-add-free type="button">Add free line</button></div></div></div>`).join("")}</div>`
      : `<div class="card doc">${invoiceDocHtml(p)}</div>`}`;
  if (editing) bindLines(view, inv.items, () => { save(); viewInvoice(p, true); });
  view.querySelector("#edit").addEventListener("click", () => viewInvoice(p, !editing));
  view.querySelector("#invDate").addEventListener("change", (e) => { inv.date = e.target.value; save(); });
  view.querySelector("#pdf").addEventListener("click", () => printInvoice(p));
  view.querySelector("#back").addEventListener("click", () => {
    if (!confirm("Remove this invoice and go back to the project? It can be created again.")) return;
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
  window.print();
}
function printInvoice(p) {
  const { inv } = invoiceParts(p);
  document.getElementById("print").innerHTML = `
    ${docHead("Invoice", inv.number, [`Date: ${inv.date}`, `Payable by: ${new Date(new Date(inv.date).getTime() + policy().paymentDays * 864e5).toISOString().slice(0, 10)}`], p)}
    ${invoiceDocHtml(p)}
    <div class="doc-foot">Payable within ${policy().paymentDays} days without deduction. Prices in EUR. ${COMPANY} is a fictional company used for this demo.</div>`;
  window.print();
}

// ---------- Materials ----------
function viewMaterials() {
  view.innerHTML = `
    ${localBanner()}
    <div class="bar"><div><h1>Materials</h1><p class="sub">Shop prices including 19% VAT, as listed by the supplier. Quotes use the net price plus your markup from Policy. Changes apply to items priced from now on; sent quotes never change.</p></div>
      <div class="actions"><button id="addMat">Add material</button></div></div>
    <div class="card"><table><thead><tr><th>ID</th><th>Material</th><th>Unit</th><th class="num">Price incl. VAT</th><th class="num">Net</th><th>Supplier and source</th><th>Date</th></tr></thead><tbody>
      ${store.materials.map((m, n) => `<tr>
        <td class="muted">${esc(m.id)}</td>
        <td><input class="wide" data-m="${n}" data-f="name" value="${esc(m.name)}" /></td>
        <td><input data-m="${n}" data-f="unit" value="${esc(m.unit)}" size="4" /></td>
        <td class="num"><input class="num" type="number" step="0.01" data-m="${n}" data-f="grossPrice" value="${m.grossPrice}" /></td>
        <td class="num">${money.format(Number(m.grossPrice) / (1 + VAT_RATE))}</td>
        <td><span class="src">${m.source ? `<a href="${esc(m.source)}" target="_blank" rel="noopener">${esc(m.supplier)}</a>` : esc(m.supplier)}${m.listing ? ` · ${esc(m.listing)}` : ""}</span></td>
        <td><input type="date" data-m="${n}" data-f="date" value="${esc(m.date)}" /></td></tr>`).join("")}
    </tbody></table></div>`;
  view.querySelectorAll("[data-m]").forEach((el) => el.addEventListener("change", () => {
    const m = store.materials[Number(el.dataset.m)];
    m[el.dataset.f] = el.dataset.f === "grossPrice" ? Number(el.value) || 0 : el.value;
    if (el.dataset.f === "grossPrice") { m.supplier = m.supplier.replace(/ \(edited\)$/, "") + " (edited)"; m.date = today(); }
    save();
    viewMaterials();
  }));
  view.querySelector("#addMat").addEventListener("click", () => {
    store.materials.push({ id: `M${String(store.materials.length + 1).padStart(2, "0")}`, name: "New material", unit: "pcs", grossPrice: 0, kind: "other", supplier: "Entered by hand", listing: "", source: "", date: today() });
    save();
    viewMaterials();
  });
}

// ---------- Labour ----------
function viewLabour() {
  view.innerHTML = `
    ${localBanner()}
    <div class="bar"><div><h1>Labour rates</h1><p class="sub">Your firm's own hourly rates, net. The starting values are placeholders chosen by the team; set your real rates here.</p></div>
      <div class="actions"><button id="addLab">Add rate</button></div></div>
    <div class="card"><table style="max-width:560px"><thead><tr><th>ID</th><th>Work</th><th class="num">EUR per hour (net)</th></tr></thead><tbody>
      ${store.labour.map((l, n) => `<tr><td class="muted">${esc(l.id)}</td><td><input class="wide" data-l="${n}" data-f="name" value="${esc(l.name)}" /></td>
        <td class="num"><input class="num" type="number" step="0.5" data-l="${n}" data-f="rate" value="${l.rate}" /></td></tr>`).join("")}
    </tbody></table></div>`;
  view.querySelectorAll("[data-l]").forEach((el) => el.addEventListener("change", () => {
    const l = store.labour[Number(el.dataset.l)];
    l[el.dataset.f] = el.dataset.f === "rate" ? Number(el.value) || 0 : el.value;
    save();
  }));
  view.querySelector("#addLab").addEventListener("click", () => {
    store.labour.push({ id: `L${store.labour.length + 1}`, name: "New kind of work", rate: 0 });
    save();
    viewLabour();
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
    <div class="bar"><div><h1>Policy</h1><p class="sub">The firm's own rules. LiveQuote applies them to items priced from now on. Sent quotes and invoices never change.</p></div>
      <div class="actions"><button id="resetPolicy">Back to starting values</button></div></div>
    <div class="card"><table style="max-width:720px"><tbody>
      ${POLICY_FIELDS.map(([k, label, unit, step]) => `<tr><td>${esc(label)}</td><td class="num"><input class="num" type="number" min="0" step="${step}" data-p="${k}" value="${pol[k]}" /></td><td>${unit}</td><td class="src">${Number(pol[k]) === Number(POLICY[k]) ? "starting value" : `changed (start: ${POLICY[k]})`}</td></tr>`).join("")}
    </tbody></table>
    <p class="src" style="margin-top:12px">Discounts are not set by notes or by the AI. A customer asking for a discount in a note changes nothing; the guard log records it.</p></div>`;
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
  view.innerHTML = `
    ${localBanner()}
    <div class="bar"><div><h1>Recipes</h1><p class="sub">How LiveQuote turns a known object into parts, hardware and hours. Anything without a recipe becomes a yellow item for a person to price.</p></div></div>
    ${Object.entries(RECIPES).map(([key, r]) => `<div class="card"><h2>${esc(r.label)} <span class="pill green">green</span></h2>
      <p>${esc(r.plan)}</p>
      <p class="src">Needs: ${r.needs.join(", ")} · Materials: ${r.materials.map(materialName).map(esc).join(", ")}</p>
      <p class="src">From your Policy: ${pol.wastePct}% cutting waste on panels and edge banding; ${pol.oilLitresPerM2} l oil per m² for solid wood; ${pol.materialMarkupPct}% markup on materials. Edge banding for boards. Internal name: ${key}</p></div>`).join("")}`;
}

// ---------- Checks ----------
async function viewChecks() {
  if (!local) store.events = (await api("/api/store").catch(() => store)).events || [];
  const events = (store.events || []).slice(0, 30);
  view.innerHTML = `
    ${localBanner()}
    <div class="bar"><div><h1>Checks</h1><p class="sub">The same checks the pipeline runs on every change before anything goes live.</p></div>
      ${local ? "" : `<div class="actions"><button id="rerun">Run again</button></div>`}</div>
    <div class="card"><h2 id="checkHead">${local ? "The checks run on the local server and in the GitHub pipeline" : "Running…"}</h2>${local ? `<p class="muted">This browser-only copy was published only because every check passed in the pipeline.</p>` : `<pre class="out" id="checkOut"></pre>`}</div>
    <div class="card"><h2>Guard log</h2>${events.length ? `<table><thead><tr><th>When</th><th>What</th><th>Detail</th></tr></thead><tbody>${events.map((e) => `<tr><td class="src">${when(e.at)}</td><td>${esc(e.kind)}</td><td>${esc(e.detail)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nothing blocked or masked yet.</p>`}</div>`;
  if (local) return;
  view.querySelector("#rerun").addEventListener("click", viewChecks);
  try {
    const r = await api("/api/checks");
    view.querySelector("#checkHead").innerHTML = r.ok ? `<span class="ok">All checks passed</span>` : `<span class="bad">Checks failed</span>`;
    view.querySelector("#checkOut").textContent = r.output;
  } catch (e) {
    view.querySelector("#checkHead").textContent = "The checks could not run";
    view.querySelector("#checkOut").textContent = e.message;
  }
}

// ---------- start ----------
(async () => {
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
  route();
})();

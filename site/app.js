import { RECIPES, priceItem, totals, lineCents } from "./quote.js";
import { VAT_RATE } from "./data.js";

// ---------- state and saving ----------
let store = null;
const view = document.getElementById("view");
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
const eur = (cents) => money.format(cents / 100);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const uid = () => Math.random().toString(36).slice(2, 9);
const today = () => new Date().toISOString().slice(0, 10);
const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const SIZE_KEYS = ["length", "width", "height", "depth", "shelves"];

async function api(path, options = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    api("/api/store", { method: "PUT", body: JSON.stringify({ materials: store.materials, labour: store.labour, projects: store.projects }) })
      .catch((e) => toast(`Not saved: ${e.message}`, true));
  }, 300);
}
const logEvent = (kind, detail) => api("/api/event", { method: "POST", body: JSON.stringify({ kind, detail }) }).catch(() => {});

function toast(text, error = false) {
  const t = document.getElementById("toast");
  t.textContent = text;
  t.className = error ? "error" : "";
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => (t.hidden = true), 4000);
}

// ---------- project helpers ----------
const data = () => ({ materials: store.materials, labour: store.labour });
const project = (id) => store.projects.find((p) => p.id === id);
const materialName = (id) => store.materials.find((m) => m.id === id)?.name || id || "no material";

function reprice(item) {
  const r = priceItem(item, data());
  item.status = r.status;
  item.reasons = r.reasons;
  item.lines = r.lines;
  item.confirmed = false;
}
// An item is open while it is yellow and nobody has confirmed hand-made lines for it.
const isOpen = (item) => item.status === "yellow" && !item.confirmed;
const projectLines = (p) => p.items.flatMap((i) => i.lines);
const openItems = (p) => p.items.filter(isOpen);

function snapshot(p, reason) {
  p.versions.push({ n: p.versions.length + 1, at: new Date().toISOString(), reason, netCents: totals(projectLines(p)).netCents, items: p.items.length });
}

function applyOperations(p, result) {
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
        reprice(item);
        changed++;
        continue;
      }
    }
    for (let n = 0; n < Math.max(1, op.quantity || 1); n++) {
      const item = { id: `I${p.items.length + 1}-${uid()}`, type: op.type === "other" ? `other:${op.label}` : op.type, label: op.label, note: op.note || "", material: op.material };
      for (const k of SIZE_KEYS) item[k] = op[k];
      reprice(item);
      p.items.push(item);
      changed++;
    }
  }
  return changed;
}

// ---------- routing ----------
function route() {
  if (!store) return;
  const [, page, id] = (location.hash || "#/projects").split("/");
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === (page === "project" ? "projects" : page)));
  const pages = { projects: viewProjects, project: () => viewProject(id), materials: viewMaterials, labour: viewLabour, recipes: viewRecipes, checks: viewChecks };
  (pages[page] || viewProjects)();
  view.focus();
}
window.addEventListener("hashchange", route);

// ---------- Projects ----------
function viewProjects() {
  const rows = store.projects
    .slice()
    .reverse()
    .map((p) => {
      const t = totals(projectLines(p));
      const status = p.invoice ? "Invoiced" : p.quotedAt ? "Quote sent" : "Draft";
      return `<tr class="clickable" data-open="${p.id}"><td>${esc(p.number)}</td><td>${esc(p.customer)}</td><td>${esc(p.title)}</td><td>${p.items.length}</td><td><span class="pill grey">${status}</span>${openItems(p).length ? ` <span class="pill yellow">${openItems(p).length} open</span>` : ""}</td><td class="num">${eur(t.netCents)}</td></tr>`;
    })
    .join("");
  view.innerHTML = `
    <div class="bar"><div><h1>Projects</h1><p class="sub">Every enquiry becomes a project: quote first, then notes from the job, then the invoice.</p></div></div>
    <div class="card">
      <h2>New project</h2>
      <form id="new" class="row">
        <label class="field">Customer<input name="customer" required placeholder="Café Lindner" /></label>
        <label class="field">Project<input name="title" required placeholder="Shop fit-out, Nuremberg" size="32" /></label>
        <button class="primary" type="submit">Create project</button>
      </form>
    </div>
    <div class="card">${rows ? `<table><thead><tr><th>No.</th><th>Customer</th><th>Project</th><th>Items</th><th>Status</th><th class="num">Net</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="empty">No projects yet. Create the first one above.</div>`}</div>`;
  view.querySelector("#new").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const p = { id: uid(), number: `P-2026-${String(store.projects.length + 1).padStart(3, "0")}`, customer: f.get("customer").trim(), title: f.get("title").trim(), created: new Date().toISOString(), notes: [], items: [], versions: [], invoice: null, quotedAt: null };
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
  view.innerHTML = `
    <div class="bar">
      <div><h1>${esc(p.title)}</h1><p class="sub">${esc(p.number)} · ${esc(p.customer)}${p.quotedAt ? ` · quote exported ${when(p.quotedAt)}` : ""}</p></div>
      <div class="actions">
        <button id="quotePdf" ${!p.items.length ? "disabled" : ""}>Quote PDF</button>
        <button id="invoice" class="primary" ${!p.items.length ? "disabled" : ""}>Create invoice</button>
      </div>
    </div>
    ${open.length ? `<p class="blocked">${open.length} yellow item${open.length > 1 ? "s" : ""} still open. Add the lines by hand and confirm them before you export.</p>` : ""}
    <div class="grid2">
      <section>
        <div class="card">
          <h2>Add a note</h2>
          <textarea id="noteText" placeholder="Dictate or type what the customer wants, e.g. an oak dining table 180 x 90 x 75 cm and a white bookcase 80 x 30 x 200 cm with 5 shelves."></textarea>
          <div class="row" style="margin-top:8px">
            <button id="mic" class="mic" type="button">Record</button>
            <button id="readNote" class="primary" type="button">Read note</button>
          </div>
          <p class="src" id="noteStatus" aria-live="polite"></p>
        </div>
        <div class="card">
          <h2>Notes</h2>
          ${p.notes.length ? p.notes.slice().reverse().map((n) => `<div class="note"><time>${when(n.at)}</time>${esc(n.text)}${n.questions?.length ? `<ul class="questions">${n.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}</div>`).join("") : `<p class="muted">No notes yet.</p>`}
        </div>
        <div class="card">
          <h2>Versions</h2>
          ${p.versions.length ? `<table><tbody>${p.versions.slice().reverse().map((v) => `<tr><td>v${v.n}</td><td>${esc(v.reason)}<div class="src">${when(v.at)}</div></td><td class="num">${eur(v.netCents)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">A new version is saved after every note.</p>`}
        </div>
      </section>
      <section>
        <div class="card">
          <div class="bar" style="margin-bottom:12px"><h2 style="margin:0">Items</h2><button id="addItem" type="button">Add item by hand</button></div>
          ${p.items.length ? p.items.map((i) => itemHtml(i)).join("") : `<div class="empty">Add a note and LiveQuote turns it into items.</div>`}
          ${p.items.length ? totalsHtml(t) : ""}
        </div>
      </section>
    </div>`;
  bindProject(p);
}

function statusPill(i) {
  if (i.status === "green") return `<span class="pill green">Green</span>`;
  if (i.confirmed) return `<span class="pill manual">Manual</span>`;
  return `<span class="pill yellow">Yellow</span>`;
}
function itemHtml(i) {
  const recipe = RECIPES[i.type];
  const t = totals(i.lines);
  const sizes = recipe
    ? `<div class="sizes">${recipe.needs.map((k) => `<label class="field">${k}${k === "shelves" ? "" : " (cm)"}<input type="number" min="0" data-size="${k}" value="${i[k] ?? ""}" /></label>`).join("")}
       <label class="field">material<select data-material>${["", ...recipe.materials].map((m) => `<option value="${m}" ${m === (i.material || "") ? "selected" : ""}>${m ? esc(materialName(m)) : "choose"}</option>`).join("")}</select></label></div>`
    : "";
  const lines = i.lines
    .map((l, n) => `<tr><td><input class="wide" data-line="${n}" data-f="description" value="${esc(l.description)}" /><div class="src">${esc(l.source || "")}</div></td>
      <td class="num"><input class="num" type="number" step="0.001" data-line="${n}" data-f="qty" value="${l.qty}" /></td><td>${esc(l.unit)}</td>
      <td class="num"><input class="num" type="number" step="0.01" data-line="${n}" data-f="unitNet" value="${Number(l.unitNet).toFixed(2)}" /></td>
      <td class="num">${eur(lineCents(l))}</td><td><button class="link danger" data-del="${n}" aria-label="Remove line">Remove</button></td></tr>`)
    .join("");
  return `<div class="item ${isOpen(i) ? "yellow" : ""}" data-item="${i.id}">
    <div class="item-head">${statusPill(i)}<span class="title">${esc(i.label || i.type)}</span><span class="num">${eur(t.netCents)}</span><button class="link danger" data-remove-item>Delete item</button></div>
    <div class="item-body">
      ${i.status === "yellow" ? `<div class="reasons"><strong>${i.confirmed ? "Priced by hand." : "LiveQuote cannot price this exactly."}</strong><ul>${i.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
      ${i.note ? `<p class="src">Customer note: ${esc(i.note)}</p>` : ""}
      ${sizes}
      ${i.lines.length ? `<table><thead><tr><th>Line</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price (net)</th><th class="num">Total</th><th></th></tr></thead><tbody>${lines}</tbody></table>` : ""}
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

function bindProject(p) {
  const rerender = () => { save(); viewProject(p.id); };
  const itemOf = (el) => p.items.find((i) => i.id === el.closest("[data-item]").dataset.item);

  view.querySelectorAll("[data-size]").forEach((el) => el.addEventListener("change", () => {
    const i = itemOf(el);
    i[el.dataset.size] = el.value === "" ? null : Number(el.value);
    reprice(i);
    rerender();
  }));
  view.querySelectorAll("[data-material]").forEach((el) => el.addEventListener("change", () => {
    const i = itemOf(el);
    i.material = el.value || null;
    reprice(i);
    rerender();
  }));
  view.querySelectorAll("[data-line]").forEach((el) => el.addEventListener("change", () => {
    const i = itemOf(el);
    const line = i.lines[Number(el.dataset.line)];
    line[el.dataset.f] = el.dataset.f === "description" ? el.value : Number(el.value) || 0;
    if (el.dataset.f !== "description") line.source = `${line.source ? line.source.replace(/ · edited$/, "") : "By hand"} · edited`;
    rerender();
  }));
  view.querySelectorAll("[data-del]").forEach((el) => el.addEventListener("click", () => {
    itemOf(el).lines.splice(Number(el.dataset.del), 1);
    rerender();
  }));
  view.querySelectorAll("[data-remove-item]").forEach((el) => el.addEventListener("click", () => {
    const i = itemOf(el);
    if (!confirm(`Delete "${i.label || i.type}" from this project?`)) return;
    p.items = p.items.filter((x) => x !== i);
    snapshot(p, `Deleted ${i.label || i.type}`);
    rerender();
  }));
  view.querySelectorAll("[data-add-material]").forEach((el) => el.addEventListener("change", () => {
    const m = store.materials.find((x) => x.id === el.value);
    if (!m) return;
    itemOf(el).lines.push({ kind: "material", ref: m.id, description: m.name, qty: 1, unit: m.unit, unitNet: Number(m.grossPrice) / (1 + VAT_RATE), source: `${m.supplier}, ${m.date} · by hand` });
    rerender();
  }));
  view.querySelectorAll("[data-add-labour]").forEach((el) => el.addEventListener("change", () => {
    const l = store.labour.find((x) => x.id === el.value);
    if (!l) return;
    itemOf(el).lines.push({ kind: "labour", ref: l.id, description: l.name, qty: 1, unit: "h", unitNet: Number(l.rate), source: "Labour rate · by hand" });
    rerender();
  }));
  view.querySelectorAll("[data-add-free]").forEach((el) => el.addEventListener("click", () => {
    itemOf(el).lines.push({ kind: "free", ref: null, description: "Describe this line", qty: 1, unit: "pcs", unitNet: 0, source: "By hand" });
    rerender();
  }));
  view.querySelectorAll("[data-confirm]").forEach((el) => el.addEventListener("click", () => {
    const i = itemOf(el);
    i.confirmed = true;
    snapshot(p, `Priced by hand: ${i.label || i.type}`);
    rerender();
  }));
  view.querySelector("#addItem").addEventListener("click", () => {
    const label = prompt("What is the item? (for example: Reception desk with curved front)");
    if (!label) return;
    const item = { id: `I${p.items.length + 1}-${uid()}`, type: `other:${label}`, label, note: "", material: null };
    reprice(item);
    p.items.push(item);
    rerender();
  });

  view.querySelector("#readNote").addEventListener("click", async () => {
    const text = view.querySelector("#noteText").value.trim();
    const status = view.querySelector("#noteStatus");
    if (!text) return status.textContent = "Write or record a note first.";
    const btn = view.querySelector("#readNote");
    btn.disabled = true;
    status.textContent = "Reading the note…";
    try {
      const result = await api("/api/parse", { method: "POST", body: JSON.stringify({ text, customer: p.customer, items: p.items.map(({ id, label, type, material, ...rest }) => ({ id, label, type, material, ...Object.fromEntries(SIZE_KEYS.map((k) => [k, rest[k]])) })) }) });
      const changed = applyOperations(p, result);
      p.notes.push({ at: new Date().toISOString(), text, questions: result.questions });
      snapshot(p, `Note: ${text.slice(0, 60)}${text.length > 60 ? "…" : ""}`);
      save();
      viewProject(p.id);
      toast(`${changed} item${changed === 1 ? "" : "s"} updated from the note.`);
    } catch (e) {
      btn.disabled = false;
      status.textContent = "";
      toast(e.message, true);
    }
  });
  bindMic();

  const blocked = () => {
    const n = openItems(p).length;
    if (!n) return false;
    toast(`Blocked: ${n} yellow item${n > 1 ? "s are" : " is"} still open. Price ${n > 1 ? "them" : "it"} by hand first.`, true);
    logEvent("Export blocked", `${p.number}: ${n} yellow item(s) still open.`);
    return true;
  };
  view.querySelector("#quotePdf").addEventListener("click", () => {
    if (blocked()) return;
    p.quotedAt = new Date().toISOString();
    save();
    printDoc(p, "Quote", projectLines(p), p.items);
  });
  view.querySelector("#invoice").addEventListener("click", () => {
    if (blocked()) return;
    if (!confirm("Create the invoice from the current items? You can still edit it afterwards.")) return;
    const n = store.projects.filter((x) => x.invoice).length + 1;
    p.invoice = { number: `R-2026-${String(n).padStart(3, "0")}`, date: today(), items: JSON.parse(JSON.stringify(p.items)) };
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
function viewInvoice(p) {
  const inv = p.invoice;
  const lines = inv.items.flatMap((i) => i.lines);
  const t = totals(lines);
  view.innerHTML = `
    <div class="bar">
      <div><h1>Invoice ${esc(inv.number)}</h1><p class="sub">${esc(p.title)} · ${esc(p.customer)} · ${esc(p.number)}</p></div>
      <div class="actions"><button id="back">Back to the quote</button><button id="pdf" class="primary">Invoice PDF</button></div>
    </div>
    <div class="card">
      <div class="row" style="margin-bottom:14px"><label class="field">Invoice date<input type="date" id="invDate" value="${esc(inv.date)}" /></label></div>
      ${inv.items.map((i, a) => `<h2 style="margin-top:14px">${esc(i.label || i.type)}</h2>
        <table><thead><tr><th>Line</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price (net)</th><th class="num">Total</th></tr></thead><tbody>
        ${i.lines.map((l, b) => `<tr><td><input class="wide" data-a="${a}" data-b="${b}" data-f="description" value="${esc(l.description)}" /></td>
          <td class="num"><input class="num" type="number" step="0.001" data-a="${a}" data-b="${b}" data-f="qty" value="${l.qty}" /></td><td>${esc(l.unit)}</td>
          <td class="num"><input class="num" type="number" step="0.01" data-a="${a}" data-b="${b}" data-f="unitNet" value="${Number(l.unitNet).toFixed(2)}" /></td>
          <td class="num">${eur(lineCents(l))}</td></tr>`).join("")}</tbody></table>`).join("")}
      ${totalsHtml(t)}
    </div>`;
  view.querySelectorAll("[data-a]").forEach((el) => el.addEventListener("change", () => {
    const l = inv.items[Number(el.dataset.a)].lines[Number(el.dataset.b)];
    l[el.dataset.f] = el.dataset.f === "description" ? el.value : Number(el.value) || 0;
    save();
    viewInvoice(p);
  }));
  view.querySelector("#invDate").addEventListener("change", (e) => { inv.date = e.target.value; save(); });
  view.querySelector("#pdf").addEventListener("click", () => printDoc(p, "Invoice", lines, inv.items));
  view.querySelector("#back").addEventListener("click", () => {
    if (!confirm("Go back to the quote? The invoice is removed and can be created again.")) return;
    p.invoice = null;
    save();
    viewProject(p.id);
  });
}

// ---------- printable quote / invoice ----------
function printDoc(p, kind, lines, items) {
  const t = totals(lines);
  const isInvoice = kind === "Invoice";
  const date = isInvoice ? p.invoice.date : today();
  const valid = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  let pos = 0;
  document.getElementById("print").innerHTML = `
    <div class="doc-head"><div><div class="company">Holzwerk Nord GmbH</div><div>Carpentry and fit-out · Nuremberg</div></div>
      <div style="text-align:right">${kind} ${isInvoice ? esc(p.invoice.number) : esc(p.number)}<br />Date: ${date}${isInvoice ? "" : `<br />Valid until: ${valid}`}</div></div>
    <div style="margin-bottom:10mm">To: ${esc(p.customer)}<br />Project: ${esc(p.title)}</div>
    <h1>${kind}</h1>
    <table><thead><tr><th>Pos.</th><th>Description</th><th class="num">Qty</th><th>Unit</th><th class="num">Unit price</th><th class="num">Total</th></tr></thead><tbody>
      ${items.map((i) => `<tr class="group"><td colspan="6">${esc(i.label || i.type)}${(() => { const r = RECIPES[i.type]; return r ? ` (${r.needs.filter((k) => i[k]).map((k) => `${k} ${i[k]}`).join(", ")}, ${esc(materialName(i.material))})` : ""; })()}</td></tr>
        ${i.lines.map((l) => `<tr><td>${++pos}</td><td>${esc(l.description)}</td><td class="num">${l.qty}</td><td>${esc(l.unit)}</td><td class="num">${money.format(Number(l.unitNet))}</td><td class="num">${eur(lineCents(l))}</td></tr>`).join("")}`).join("")}
    </tbody></table>
    ${totalsHtml(t)}
    <div class="doc-foot">${isInvoice ? "Payable within 14 days without deduction." : "This quote is valid for 30 days."} Prices in EUR. Holzwerk Nord GmbH is a fictional company used for this demo.</div>`;
  window.print();
}

// ---------- Materials ----------
function viewMaterials() {
  view.innerHTML = `
    <div class="bar"><div><h1>Materials</h1><p class="sub">Shop prices including 19% VAT, as listed by the supplier. Quotes use the net price. Changes apply to new and re-priced items; existing lines keep their price.</p></div>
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

// ---------- Recipes ----------
function viewRecipes() {
  view.innerHTML = `
    <div class="bar"><div><h1>Recipes</h1><p class="sub">How LiveQuote turns a known object into parts, hardware and hours. Anything without a recipe becomes a yellow item for a person to price.</p></div></div>
    ${Object.entries(RECIPES).map(([key, r]) => `<div class="card"><h2>${esc(r.label)} <span class="pill green">green</span></h2>
      <p>${esc(r.plan)}</p>
      <p class="src">Needs: ${r.needs.join(", ")} · Materials: ${r.materials.map(materialName).map(esc).join(", ")}</p>
      <p class="src">Added automatically: 10% cutting waste on panels and edge banding; oil and oiling time for solid wood; edge banding for boards. Internal name: ${key}</p></div>`).join("")}`;
}

// ---------- Checks ----------
async function viewChecks() {
  store.events = (await api("/api/store").catch(() => store)).events || [];
  const events = store.events.slice(0, 30);
  view.innerHTML = `
    <div class="bar"><div><h1>Checks</h1><p class="sub">The same checks the pipeline runs before anything goes live, run now on this laptop.</p></div>
      <div class="actions"><button id="rerun">Run again</button></div></div>
    <div class="card"><h2 id="checkHead">Running…</h2><pre class="out" id="checkOut"></pre></div>
    <div class="card"><h2>Guard log</h2>${events.length ? `<table><thead><tr><th>When</th><th>What</th><th>Detail</th></tr></thead><tbody>${events.map((e) => `<tr><td class="src">${when(e.at)}</td><td>${esc(e.kind)}</td><td>${esc(e.detail)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nothing blocked or masked yet.</p>`}</div>`;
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
    view.innerHTML = `<div class="card"><h1>LiveQuote needs its local server</h1><p>Start it with <code>npm start</code> in the project folder, then open <code>http://localhost:3000</code>.</p></div>`;
    return;
  }
  route();
})();

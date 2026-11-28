// The pricing rules. Every euro LiveQuote shows comes from here, never from the AI.
// The AI only fills in the item form (type, sizes, material). This code turns each item into
// material and labour lines using a recipe, prices them from the catalogue, and sorts the item:
//   green:  a recipe exists and every size, material and price is known -> priced by code
//   yellow: no recipe, something missing, or no price -> a person must add the lines by hand
// Money is calculated in cents so totals never drift.
import { MATERIALS, LABOUR, VAT_RATE, POLICY } from "./data.js";

const SOLID = ["M01", "M02"]; // solid wood: gets oiled, no edge banding
const BOARD = ["M03", "M04", "M05"]; // sheet boards: get edge banding on visible edges

// Each recipe: the sizes it needs (cm), which materials it may be built from, and how it
// becomes parts, hardware and hours. Based on common simple construction plans.
// `p` carries the firm's policy: waste factor `w` and oil use `oil` (litres per m² of panel).
export const RECIPES = {
  table: {
    label: "Table or desk",
    needs: ["length", "width", "height"],
    materials: [...SOLID, ...BOARD],
    plan: "Top panel; frame and 4 legs welded from 40x40 steel tube; 16 screws fix the top; oil for solid wood.",
    build({ length: L, width: W, height: H }, m, p) {
      const top = (L * W) / 10000;
      const parts = [
        ["mat", m, top * p.w, "Table top"],
        ["mat", "M07", (4 * H + 2 * (L + W)) / 100, "Legs and frame"],
        ["mat", "M10", 16, "Fixing the top to the frame"],
        ["lab", "L1", 1.5, "Cutting and sanding the top"],
        ["lab", "L2", 3, "Welding the frame"],
        ["lab", "L4", 0.5, "Assembly"],
      ];
      if (SOLID.includes(m)) parts.push(["mat", "M13", top * p.oil, "Oiling the top"], ["lab", "L3", 1, "Oiling"]);
      if (BOARD.includes(m)) parts.push(["mat", "M09", ((2 * (L + W)) / 100) * p.w, "Edges of the top"]);
      return parts;
    },
  },
  bookcase: {
    label: "Bookcase or shelving unit",
    needs: ["width", "depth", "height", "shelves"],
    materials: [...SOLID, ...BOARD],
    plan: "2 sides, top and bottom, loose shelves on pins, 3 mm back panel screwed every 15 cm.",
    build({ width: W, depth: D, height: H, shelves: n }, m, p) {
      const panels = (2 * D * H + 2 * W * D + n * W * D) / 10000;
      const parts = [
        ["mat", m, panels * p.w, "Sides, top, bottom and shelves"],
        ["mat", "M06", (W * H) / 10000, "Back panel"],
        ["mat", "M10", 16 + Math.ceil((2 * (W + H)) / 15), "Carcass joints and back panel"],
        ["mat", "M11", 4 * n, "Shelf supports"],
        ["lab", "L1", 2 + 0.25 * n, "Cutting and drilling"],
        ["lab", "L4", 1, "Assembly"],
      ];
      if (SOLID.includes(m)) parts.push(["mat", "M13", panels * p.oil, "Oiling"], ["lab", "L3", 1.5, "Oiling"]);
      if (BOARD.includes(m)) parts.push(["mat", "M09", ((2 * H + (2 + n) * W) / 100) * p.w, "Front edges"]);
      return parts;
    },
  },
  wall_shelf: {
    label: "Wall shelf",
    needs: ["length", "depth"],
    materials: [...SOLID, ...BOARD],
    plan: "One board on steel brackets (2 up to 120 cm, else 3), 4 screws per bracket.",
    build({ length: L, depth: D }, m, p) {
      const board = (L * D) / 10000;
      const brackets = L <= 120 ? 2 : 3;
      const parts = [
        ["mat", m, board * p.w, "Shelf board"],
        ["mat", "M12", brackets, "Brackets"],
        ["mat", "M10", 4 * brackets, "Fixing the brackets"],
        ["lab", "L1", 0.5, "Cutting and sanding"],
        ["lab", "L4", 0.5, "Mounting on the wall"],
      ];
      if (SOLID.includes(m)) parts.push(["mat", "M13", board * p.oil, "Oiling"], ["lab", "L3", 0.5, "Oiling"]);
      if (BOARD.includes(m)) parts.push(["mat", "M09", (L / 100) * p.w, "Front edge"]);
      return parts;
    },
  },
};

const round3 = (x) => Math.round(x * 1000) / 1000;
export const lineCents = (line) => Math.round(Number(line.qty) * Number(line.unitNet) * 100 + 1e-9);

// Net price of one unit of a catalogue material: shop price without VAT, plus the firm's markup.
export const materialNet = (mat, policy = POLICY) =>
  (Number(mat.grossPrice) / (1 + VAT_RATE)) * (1 + Number(policy.materialMarkupPct || 0) / 100);

// Turns one item into a priced result. Never throws on bad input: problems make it yellow.
export function priceItem(item, data = {}) {
  const materials = data.materials || MATERIALS;
  const labour = data.labour || LABOUR;
  const policy = { ...POLICY, ...(data.policy || {}) };
  const recipe = RECIPES[item.type];
  if (!recipe) return { status: "yellow", reasons: [`No recipe for "${item.label || item.type || "this object"}". Add the lines by hand.`], lines: [] };

  const reasons = [];
  for (const key of recipe.needs) {
    const v = Number(item[key]);
    if (item[key] === null || item[key] === undefined || item[key] === "" || !Number.isFinite(v) || v <= 0) reasons.push(`Missing ${key}.`);
  }
  if (!item.material) reasons.push("Missing material.");
  else if (!recipe.materials.includes(item.material)) reasons.push(`This recipe cannot use material ${item.material}.`);
  if (reasons.length) return { status: "yellow", reasons, lines: [] };

  const sizes = Object.fromEntries(recipe.needs.map((k) => [k, Number(item[k])]));
  const p = { w: 1 + Number(policy.wastePct) / 100, oil: Number(policy.oilLitresPerM2) };
  const lines = [];
  for (const [kind, ref, rawQty, purpose] of recipe.build(sizes, item.material, p)) {
    if (kind === "mat") {
      const mat = materials.find((x) => x.id === ref);
      if (!mat || !(Number(mat.grossPrice) > 0)) {
        reasons.push(`No price for material ${ref}.`);
        continue;
      }
      lines.push({ kind: "material", ref, description: `${mat.name} (${purpose})`, qty: round3(rawQty), unit: mat.unit,
        unitNet: materialNet(mat, policy), source: `${mat.supplier}, ${mat.date}` });
    } else {
      const lab = labour.find((x) => x.id === ref);
      if (!lab || !(Number(lab.rate) > 0)) {
        reasons.push(`No rate for ${ref}.`);
        continue;
      }
      lines.push({ kind: "labour", ref, description: `${lab.name} (${purpose})`, qty: round3(rawQty), unit: "h",
        unitNet: Number(lab.rate), source: "Labour rate" });
    }
  }
  if (reasons.length) return { status: "yellow", reasons, lines: [] };
  return { status: "green", reasons: [], lines };
}

// Totals for a list of lines, in cents.
export function totals(lines) {
  const netCents = lines.reduce((sum, l) => sum + lineCents(l), 0);
  const vatCents = Math.round(netCents * VAT_RATE);
  return { netCents, vatCents, grossCents: netCents + vatCents };
}

const itemCents = (item) => totals(item.lines || []).netCents;

// What changed between the quote the customer received and the items now.
// Each change carries the difference in net cents, so quote + changes = current, to the cent.
export function changesSince(quoteItems, currentItems) {
  const before = new Map(quoteItems.map((i) => [i.id, i]));
  const changes = [];
  for (const item of currentItems) {
    const old = before.get(item.id);
    const after = itemCents(item);
    if (!old) {
      changes.push({ id: item.id, kind: "added", label: item.label || item.type, beforeCents: 0, afterCents: after, deltaCents: after, why: item.lastChange?.why || "" , at: item.lastChange?.at || null });
      continue;
    }
    before.delete(item.id);
    const was = itemCents(old);
    if (was !== after || JSON.stringify(old.lines) !== JSON.stringify(item.lines)) {
      changes.push({ id: item.id, kind: "changed", label: item.label || item.type, beforeCents: was, afterCents: after, deltaCents: after - was, why: item.lastChange?.why || "", at: item.lastChange?.at || null });
    }
  }
  for (const old of before.values()) {
    const was = itemCents(old);
    changes.push({ id: old.id, kind: "removed", label: old.label || old.type, beforeCents: was, afterCents: 0, deltaCents: -was, why: "", at: null });
  }
  return changes;
}

// The invoice must equal the sent quote plus every change. Returns the numbers and whether they agree.
export function reconcile(quoteItems, currentItems) {
  const quoteNet = totals(quoteItems.flatMap((i) => i.lines || [])).netCents;
  const currentNet = totals(currentItems.flatMap((i) => i.lines || [])).netCents;
  const changeNet = changesSince(quoteItems, currentItems).reduce((s, c) => s + c.deltaCents, 0);
  return { quoteNet, changeNet, currentNet, agrees: quoteNet + changeNet === currentNet };
}

// The helper the checks test: a list of items in, totals out.
// Yellow items add nothing to the total, and a quote with a yellow item cannot be exported.
export function quote({ items }) {
  if (!Array.isArray(items)) throw new Error('"items" must be a list');
  const results = items.map((item) => priceItem(item));
  const t = totals(results.flatMap((r) => r.lines));
  const yellow = results.filter((r) => r.status === "yellow").length;
  return {
    net: t.netCents / 100,
    vat: t.vatCents / 100,
    gross: t.grossCents / 100,
    green: results.length - yellow,
    yellow,
    canExport: yellow === 0 && results.length > 0,
  };
}

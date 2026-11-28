// Check: the invoice equals the sent quote plus every change, exact to the cent,
// and every change after the quote is listed (nothing given away for free).
import { fileURLToPath } from "node:url";
import { priceItem, changesSince, reconcile } from "../site/quote.js";

const item = (id, fields) => ({ id, ...fields, ...priceItem(fields) });

export function invoiceChecks() {
  const problems = [];
  const quoteItems = [
    item("A", { type: "table", length: 180, width: 90, height: 75, material: "M01", label: "Oak table" }),
    item("B", { type: "bookcase", width: 80, depth: 30, height: 200, shelves: 5, material: "M04", label: "Bookcase" }),
    item("C", { type: "wall_shelf", length: 100, depth: 25, material: "M02", label: "Shelf" }),
  ];
  const now = [
    item("A", { type: "table", length: 180, width: 90, height: 75, material: "M02", label: "Beech table" }), // changed
    quoteItems[1], // unchanged
    item("D", { type: "wall_shelf", length: 150, depth: 25, material: "M02", label: "Long shelf" }), // added
  ]; // C removed

  const changes = changesSince(quoteItems, now);
  const kinds = changes.map((c) => `${c.id}:${c.kind}`).sort().join(",");
  if (kinds !== "A:changed,C:removed,D:added") problems.push(`changes after the quote are not all listed: got ${kinds}`);
  if (changes.some((c) => c.id === "B")) problems.push("an unchanged item is listed as a change");

  const r = reconcile(quoteItems, now);
  if (!r.agrees) problems.push(`quote ${r.quoteNet} + changes ${r.changeNet} does not equal the invoice ${r.currentNet} (cents)`);
  if (r.quoteNet !== 98054) problems.push(`the quote total moved: expected 98054 cents (575.82 + 308.59 + 96.13), got ${r.quoteNet}`);
  return { problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = invoiceChecks();
  console.log(r.problems.length ? "Invoice: FAILED" : "Invoice: quote + changes = invoice, every change listed");
  for (const p of r.problems) console.log(`  WRONG  ${p}`);
  process.exit(r.problems.length ? 1 : 0);
}

// Guards around the AI step. Pure functions, so the checks can test them without a network.
import { z } from "zod";

// What the AI may return: object type, sizes and material per item. No field can hold money.
export const ItemOp = z.object({
  action: z.enum(["add", "change", "remove"]),
  target: z.string().nullable().describe("id of an existing item for change/remove, else null"),
  type: z.enum(["table", "bookcase", "wall_shelf", "other"]),
  label: z.string().describe("short English name of the object, e.g. 'Oak dining table'"),
  quantity: z.number().int().min(1),
  length: z.number().nullable().describe("cm"),
  width: z.number().nullable().describe("cm"),
  height: z.number().nullable().describe("cm"),
  depth: z.number().nullable().describe("cm"),
  shelves: z.number().int().nullable(),
  material: z.string().nullable().describe("catalogue id such as M01, or null if not stated or not in the catalogue"),
  note: z.string().describe("anything the customer said about this item that the fields cannot hold"),
});
export const ParseResult = z.object({
  operations: z.array(ItemOp),
  questions: z.array(z.string()).describe("questions to ask the customer about missing details"),
});

const MONEY = /price|cost|amount|discount|rabatt|total|eur|euro|vat|net|gross|rate/i;

// Returns every key in the AI output that looks like money. Must be empty, or the output is rejected.
export function findMoneyKeys(value, path = "") {
  if (Array.isArray(value)) return value.flatMap((v, i) => findMoneyKeys(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => [
      ...(MONEY.test(k) ? [`${path}.${k}`] : []),
      ...findMoneyKeys(v, `${path}.${k}`),
    ]);
  }
  return [];
}

// Removes personal data before anything leaves the laptop.
export function maskPersonalData(text, names = []) {
  let out = String(text);
  for (const name of names.filter((n) => n && n.trim().length > 1)) {
    out = out.split(name.trim()).join("[CUSTOMER]");
  }
  out = out.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[EMAIL]");
  // Phone numbers start with + or 0 (German style), so sizes like "180 90 75" stay untouched.
  out = out.replace(/(?:\+|\b0)\d[\d\s/().-]{5,}\d/g, "[PHONE]");
  return out;
}

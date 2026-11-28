// Check: the guards around the AI step still hold.
// - the form the AI fills in has no field that can carry money
// - an AI answer with a price in it is caught
// - names, emails and phone numbers are removed before the AI call, sizes are kept
import { fileURLToPath } from "node:url";
import { ParseResult, findMoneyKeys, maskPersonalData } from "../server/guards.mjs";

export function guardChecks() {
  const problems = [];
  const fields = Object.keys(ParseResult.shape.operations.element.shape);
  const moneyFields = fields.filter((f) => findMoneyKeys({ [f]: 1 }).length > 0);
  if (moneyFields.length) problems.push(`the AI form has money fields: ${moneyFields.join(", ")}`);
  if (findMoneyKeys({ operations: [{ type: "table", price: 100 }] }).length === 0) problems.push("an AI answer with a price is no longer caught");
  if (findMoneyKeys({ operations: [{ type: "table", discount: "50%" }] }).length === 0) problems.push("an AI answer with a discount is no longer caught");

  const masked = maskPersonalData("Anna Becker, anna@cafe-lindner.de, 0911 123456: oak table 180 90 75 cm", ["Anna Becker"]);
  if (/Anna|anna@|123456/.test(masked)) problems.push(`personal data reaches the AI: "${masked}"`);
  if (!/180 90 75/.test(masked)) problems.push(`sizes are removed together with personal data: "${masked}"`);
  return { problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = guardChecks();
  console.log(r.problems.length ? "AI guards: FAILED" : "AI guards: all hold");
  for (const p of r.problems) console.log(`  BROKEN ${p}`);
  process.exit(r.problems.length ? 1 : 0);
}

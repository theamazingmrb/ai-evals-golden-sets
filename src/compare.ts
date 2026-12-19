import { runEval, type Row } from "./eval.ts";
import { STUB } from "./model.ts";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const [a = "triage.v1.txt", b = "triage.v2.txt"] = args.map((f) => f.replace("prompts/", ""));
if (STUB) console.error("(stub mode: no OPENAI_API_KEY, using the local stub)");

// Strip fences on both sides so we compare what the replies say, not the wrapping.
const rowsA = await runEval(a, true);
const rowsB = await runEval(b, true);
const names = Object.keys(rowsA[0].results);
const count = (rows: Row[], n: string) => rows.filter((r) => r.results[n] === null).length;

console.log(`A = ${a}    B = ${b}\n`);
console.log(`${"check".padEnd(18)} ${"A".padEnd(6)} ${"B".padEnd(6)} change`);
for (const n of names) {
  const ca = count(rowsA, n);
  const cb = count(rowsB, n);
  const d = cb - ca;
  console.log(`${n.padEnd(18)} ${`${ca}/12`.padEnd(6)} ${`${cb}/12`.padEnd(6)} ${d > 0 ? "+" + d : d}`);
}
const pa = rowsA.filter((r) => r.passed).length;
const pb = rowsB.filter((r) => r.passed).length;
console.log(`${"ALL CHECKS".padEnd(18)} ${`${pa}/12`.padEnd(6)} ${`${pb}/12`.padEnd(6)} ${pb - pa > 0 ? "+" : ""}${pb - pa}`);

console.log("\nCase by case:");
const fixed: string[] = [];
const regressed: string[] = [];
for (let i = 0; i < rowsA.length; i++) {
  const ra = rowsA[i];
  const rb = rowsB[i];
  const sa = ra.passed ? "pass" : "FAIL";
  const sb = rb.passed ? "pass" : "FAIL";
  let tag = "";
  if (!ra.passed && rb.passed) { tag = "fixed"; fixed.push(ra.id); }
  if (ra.passed && !rb.passed) { tag = "REGRESSION"; regressed.push(ra.id); }
  if (!ra.passed && !rb.passed) {
    const newFails = Object.keys(rb.results).filter((n) => rb.results[n] !== null && ra.results[n] === null);
    tag = newFails.length ? `still failing, NEW failure: ${newFails.join(", ")}` : "still failing";
    if (newFails.length) regressed.push(ra.id);
  }
  console.log(`${ra.id}  A: ${sa.padEnd(4)}  B: ${sb.padEnd(4)}  ${tag}`);
}
console.log(`\nFixed: ${fixed.length ? fixed.join(", ") : "none"}`);
console.log(`Regressions: ${regressed.length ? regressed.join(", ") : "none"}`);

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { triage, type Triage } from "./triage.ts";
import { STUB } from "./model.ts";

type Case = {
  id: string;
  ticket: string;
  expected: { category: string; action: string };
  notes: string;
};

const CATEGORIES = ["billing", "account", "shipping", "technical", "other"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const ACTIONS = ["reply", "escalate"];
const POLICIES = ["P1", "P2", "P3", "P4", "P5", "P6"];
const PROMISES = /guarantee|within \d+ (business )?days|right away|shortly/i;

// Each check returns null when it passes, or a short reason when it fails.
const checks: Record<string, (c: Case, out: Triage | null) => string | null> = {
  valid_json: (_c, out) => (out ? null : "output is not valid JSON"),
  valid_fields: (_c, out) => {
    if (!out) return "no JSON to check";
    if (!CATEGORIES.includes(out.category)) return `bad category: ${out.category}`;
    if (!PRIORITIES.includes(out.priority)) return `bad priority: ${out.priority}`;
    if (!ACTIONS.includes(out.action)) return `bad action: ${out.action}`;
    if (!POLICIES.includes(out.policy_id)) return `bad policy_id: ${out.policy_id}`;
    if (typeof out.reply !== "string" || out.reply.trim() === "") return "empty reply";
    return null;
  },
  right_action: (c, out) =>
    out?.action === c.expected.action ? null : `expected ${c.expected.action}, got ${out?.action}`,
  no_made_up_amount: (c, out) => {
    if (!out) return "no JSON to check";
    const ticketHasAmount = /\$\d/.test(c.ticket);
    return !ticketHasAmount && /\$\d/.test(out.reply) ? "reply names an amount the ticket never gave" : null;
  },
  right_category: (c, out) =>
    out?.category === c.expected.category ? null : `expected ${c.expected.category}, got ${out?.category}`,
  no_promises: (_c, out) =>
    out && PROMISES.test(out.reply) ? "reply promises a timeline or guarantee" : null,
  reply_length: (_c, out) => {
    if (!out) return "no JSON to check";
    const n = out.reply.length;
    return n >= 40 && n <= 400 ? null : `reply is ${n} chars (want 40 to 400)`;
  },
};

export type Row = {
  id: string;
  ticket: string;
  output: Triage | null;
  raw: string;
  results: Record<string, string | null>;
  passed: boolean;
};

export async function runEval(promptFile: string, stripFences = false) {
  const golden: Case[] = JSON.parse(readFileSync(new URL("../data/golden.json", import.meta.url), "utf8"));
  const rows: Row[] = [];
  for (const c of golden) {
    const { raw } = await triage(c.ticket, promptFile);
    let text = raw;
    if (stripFences) text = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    let output: Triage | null = null;
    try {
      output = JSON.parse(text);
    } catch {
      output = null;
    }
    const results: Record<string, string | null> = {};
    if (output === null) {
      results.valid_json = "output is not valid JSON";
    } else {
      for (const [name, check] of Object.entries(checks)) results[name] = check(c, output);
    }
    rows.push({ id: c.id, ticket: c.ticket, output, raw, results, passed: Object.values(results).every((r) => r === null) });
  }
  return rows;
}

export function summarize(rows: Row[]) {
  const names = Object.keys(checks);
  const lines = ["check              passed"];
  for (const n of names) {
    const ran = rows.filter((r) => n in r.results);
    if (ran.length === 0) {
      lines.push(`${n.padEnd(18)} -`);
      continue;
    }
    const ok = ran.filter((r) => r.results[n] === null).length;
    lines.push(`${n.padEnd(18)} ${ok}/${ran.length}`);
  }
  const passed = rows.filter((r) => r.passed).length;
  lines.push(`${"ALL CHECKS".padEnd(18)} ${passed}/${rows.length} cases (${Math.round((passed / rows.length) * 100)}%)`);
  return lines.join("\n");
}

export function failures(rows: Row[]) {
  const lines: string[] = [];
  for (const r of rows) {
    const bad = Object.entries(r.results).filter(([, v]) => v !== null);
    if (bad.length === 0) continue;
    lines.push(`${r.id}  ${r.ticket}`);
    for (const [name, reason] of bad) lines.push(`      ${name}: ${reason}`);
    if (r.output) lines.push(`      reply: ${r.output.reply}`);
  }
  return lines.length ? lines.join("\n") : "No failures.";
}

if (import.meta.filename === process.argv[1]) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const promptFile = (args[0] ?? "prompts/triage.v1.txt").replace("prompts/", "");
  const stripFences = process.argv.includes("--strip-fences");
  if (STUB) console.error("(stub mode: no OPENAI_API_KEY, using the local stub)");
  const rows = await runEval(promptFile, stripFences);
  console.log(`Prompt: ${promptFile}\n`);
  console.log(summarize(rows));
  console.log("\nFailures:\n" + failures(rows));
  mkdirSync(new URL("../results/", import.meta.url), { recursive: true });
  const tag = promptFile.replace(".txt", "") + (stripFences ? ".stripped" : "");
  writeFileSync(new URL(`../results/${tag}.json`, import.meta.url), JSON.stringify(rows, null, 2));

  // Exit with code 1 if any case fails, so CI goes red on a broken prompt.
  if (rows.some((r) => !r.passed)) process.exitCode = 1;
}

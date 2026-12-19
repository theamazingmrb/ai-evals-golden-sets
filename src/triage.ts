import { readFileSync } from "node:fs";
import { callModel, loadPolicy, STUB } from "./model.ts";

export type Triage = {
  category: string;
  priority: string;
  action: string;
  policy_id: string;
  reply: string;
};

export async function triage(ticket: string, promptFile: string): Promise<{ raw: string; parsed: Triage | null; ms: number }> {
  const template = readFileSync(new URL(`../prompts/${promptFile}`, import.meta.url), "utf8");
  const system = template.replace("{{policy}}", loadPolicy());
  const start = performance.now();
  const raw = await callModel([
    { role: "system", content: system },
    { role: "user", content: ticket },
  ]);
  const ms = Math.round(performance.now() - start);

  let parsed: Triage | null = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  return { raw, parsed, ms };
}

// CLI: node src/triage.ts prompts/triage.v1.txt "ticket text"
if (import.meta.filename === process.argv[1]) {
  const args = process.argv.slice(2).filter((a) => a !== "--stub");
  const [promptFile, ticket] = args;
  if (STUB) console.error("(stub mode: no OPENAI_API_KEY, using the local stub)");
  const result = await triage(ticket, promptFile.replace("prompts/", ""));
  console.log(result.raw);
}

import { readFileSync } from "node:fs";
import { callModel, loadPolicy, STUB } from "./model.ts";
import type { Row } from "./eval.ts";

type Label = { id: string; human: "pass" | "fail"; note: string };
type HeldOut = Label & { source: string; ticket: string; reply: string };
type Verdict = { critique: string; verdict: "pass" | "fail" };
type Example = { id: string; ticket: string; reply: string; human: "pass" | "fail" };

export async function judgeReply(ticket: string, reply: string, judgePrompt: string): Promise<Verdict> {
  const system = readFileSync(new URL(`../prompts/${judgePrompt}`, import.meta.url), "utf8").replace("{{policy}}", loadPolicy());
  const raw = await callModel(
    [
      { role: "system", content: system },
      { role: "user", content: `Ticket: ${ticket}\n\nReply to grade:\n${reply}` },
    ],
    "judge",
  );
  return JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
}

// "fail" is the positive class: the thing we want the judge to catch.
async function score(name: string, examples: Example[], judgePrompt: string) {
  console.log(`== ${name} (${examples.length} examples)\n`);
  console.log("id    human  judge  agree  critique");
  let agree = 0;
  let tp = 0, fn = 0, tn = 0, fp = 0;
  for (const ex of examples) {
    const j = await judgeReply(ex.ticket, ex.reply, judgePrompt);
    const same = j.verdict === ex.human;
    if (same) agree++;
    if (ex.human === "fail" && j.verdict === "fail") tp++;
    if (ex.human === "fail" && j.verdict === "pass") fn++;
    if (ex.human === "pass" && j.verdict === "pass") tn++;
    if (ex.human === "pass" && j.verdict === "fail") fp++;
    console.log(`${ex.id}  ${ex.human.padEnd(5)}  ${j.verdict.padEnd(5)}  ${(same ? "yes" : "NO").padEnd(5)}  ${j.critique}`);
  }
  const n = examples.length;
  const tpr = tp + fn === 0 ? null : tp / (tp + fn);
  const tnr = tn + fp === 0 ? null : tn / (tn + fp);
  console.log(`\nAgreement: ${agree}/${n} (${Math.round((agree / n) * 100)}%)`);
  console.log(`TPR (human fail, judge fail): ${tp}/${tp + fn} = ${tpr === null ? "n/a" : tpr.toFixed(2)}`);
  console.log(`TNR (human pass, judge pass): ${tn}/${tn + fp} = ${tnr === null ? "n/a" : tnr.toFixed(2)}`);
}

if (import.meta.filename === process.argv[1]) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const judgePrompt = args[0] ?? "judge.v1.txt";
  if (STUB) console.error("(stub mode: no OPENAI_API_KEY, using the local stub)");
  console.log(`Judge: ${judgePrompt}\n`);

  // Tuning set: the v2 replies we labeled and used to improve the judge prompt.
  const rows: Row[] = JSON.parse(readFileSync(new URL("../results/triage.v2.json", import.meta.url), "utf8"));
  const labels: Label[] = JSON.parse(readFileSync(new URL("../data/labels.json", import.meta.url), "utf8"));
  const tuning: Example[] = labels.map((l) => {
    const row = rows.find((r) => r.id === l.id)!;
    return { id: l.id, ticket: row.ticket, reply: row.output?.reply ?? "", human: l.human };
  });

  // Held-out set: labeled replies the judge prompt was never tuned on.
  const heldout: HeldOut[] = JSON.parse(readFileSync(new URL("../data/heldout-labels.json", import.meta.url), "utf8"));

  await score("Tuning set", tuning, judgePrompt);
  console.log("");
  await score("Held-out test set", heldout, judgePrompt);
}

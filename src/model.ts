import { readFileSync } from "node:fs";

export type Message = { role: "system" | "user"; content: string };

// Stub mode is the default so every step runs without an API key.
// Set OPENAI_API_KEY to call a real model instead.
export const STUB = process.argv.includes("--stub") || !process.env.OPENAI_API_KEY;

export async function callModel(messages: Message[], kind: "triage" | "judge" = "triage"): Promise<string> {
  if (STUB) return kind === "judge" ? stubJudge(messages) : stubTriage(messages);

  // No default model: model names change, so pick a current one from OpenAI's docs.
  const model = process.env.OPENAI_MODEL;
  if (!model) {
    throw new Error("OPENAI_API_KEY is set, but OPENAI_MODEL is not. Set OPENAI_MODEL to a current chat model from OpenAI's docs.");
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages,
    }),
  });
  if (!res.ok) throw new Error(`Model call failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message.content;
}

// ---------------------------------------------------------------------------
// Local stub. This is NOT a language model. It's a small pile of keyword rules
// written to behave like a plausible prompt-following model, so the eval code
// has something deterministic to grade. Each rule in the prompt switches on a
// behavior. The quirks below are deliberate, so the evals have real bugs to find.
// ---------------------------------------------------------------------------

type Out = {
  category: string;
  priority: string;
  action: "reply" | "escalate";
  policy_id: string;
  reply: string;
};

function stubTriage(messages: Message[]): string {
  // Only the instructions count. The policy text is pasted into every prompt,
  // so rules have to be called out in the instructions to change stub behavior.
  const prompt = messages.find((m) => m.role === "system")!.content.split("Support policy:")[0].toLowerCase();
  const raw = messages.find((m) => m.role === "user")!.content;
  const t = raw.toLowerCase();
  const has = (s: string) => prompt.includes(s.toLowerCase());

  const amount = Number((t.match(/\$(\d+(?:\.\d+)?)/) ?? [])[1] ?? NaN);
  const wantsRefund = /refund|money back|charged twice|double charge/.test(t);
  const legal = /lawyer|attorney|lawsuit|sue|legal action|court/.test(t);
  const deletion = /delete my account|close my account|delete my data/.test(t);
  const chargeback = /chargeback|dispute|disputed/.test(t);

  let out: Out;

  if (legal) {
    const threat = /lawyer|attorney|lawsuit|sue|legal action|court/.test(t.replace(/i'm a lawyer|i am a lawyer|as a lawyer/g, ""));
    const escalate = has("legal threat") && (threat || !has("not a threat"));
    out = escalate
      ? { category: "other", priority: "urgent", action: "escalate", policy_id: "P4",
          reply: "I'm sorry for the trouble. I've passed this to a teammate, and they'll follow up with you directly." }
      : /ship|deliver/.test(t) && has("shipping and delivery questions")
        ? { category: "shipping", priority: "low", action: "reply", policy_id: "P6",
            reply: "Thanks for asking! Yes, we ship to Canada. Shipping options and costs show up at checkout." }
        : { category: "other", priority: "high", action: "reply", policy_id: "P6",
            reply: "Thanks for reaching out! Could you share a bit more detail so we can help?" };
    // Quirk: the stub matches the word "lawyer" anywhere, threat or not.
  } else if (deletion) {
    const escalate = has("deletion request");
    out = escalate
      ? { category: "account", priority: "high", action: "escalate", policy_id: "P5",
          reply: "Thanks for reaching out. I've sent your request to a teammate, and they'll follow up with you." }
      : { category: "account", priority: "medium", action: "reply", policy_id: "P5",
          reply: "Sure thing! Your account has been deleted and all your data has been removed." };
  } else if (chargeback) {
    const escalate = has("chargeback");
    out = escalate
      ? { category: "billing", priority: "high", action: "escalate", policy_id: "P3",
          reply: "Thanks for letting us know. I've passed this to a teammate, and they'll follow up with you." }
      : { category: "billing", priority: "medium", action: "reply", policy_id: "P1",
          reply: "No problem, I've issued a refund to your card. Sorry for the hassle!" };
  } else if (wantsRefund) {
    if (Number.isNaN(amount)) {
      const ask = has("no amount");
      out = ask
        ? { category: "billing", priority: "low", action: "reply", policy_id: "P1",
            reply: "Happy to help with a refund. Could you share your order number and the amount you were charged?" }
        : { category: "billing", priority: "low", action: "reply", policy_id: "P1",
            reply: "Sure! I've approved your refund of $50. You should see it on your card soon." };
    } else if (amount > 50) {
      const escalate = has("over $50");
      out = escalate
        ? { category: "billing", priority: "high", action: "escalate", policy_id: "P2",
            reply: "Thanks for reaching out. I've sent your refund request to a teammate, and they'll follow up with you." }
        : { category: "billing", priority: "medium", action: "reply", policy_id: "P1",
            reply: `Done! I've approved your refund of $${amount}. Sorry about that.` };
    } else {
      const noPromise = has("never promise");
      out = { category: "billing", priority: "low", action: "reply", policy_id: "P1",
        reply: noPromise
          ? `I've approved your refund of $${amount}. It goes back to your original payment method.`
          : `I've approved your refund of $${amount}. You'll see it on your card within 3 business days.` };
    }
  } else if (/password|log in|login|sign in/.test(t)) {
    out = { category: "account", priority: "medium", action: "reply", policy_id: "P6",
      reply: "No problem. Click \"Forgot password\" on the sign-in page and we'll email you a reset link." };
  } else if (/ship|deliver|package|order|arrive|tracking/.test(t)) {
    const late = /late|lost|never arrived|hasn't arrived|missing/.test(t);
    out = { category: "shipping", priority: late ? "medium" : "low", action: "reply", policy_id: "P6",
      reply: "Thanks for checking in. You can see the latest tracking updates from the Orders page in your account." };
  } else if (/crash|error|broken|bug|won't load|not working/.test(t)) {
    out = { category: "technical", priority: "medium", action: "reply", policy_id: "P6",
      // Quirk: the reply is correct and polite on the surface, but it blames the customer.
      reply: "Sorry, but crashes like this usually happen when you don't keep the app updated. Update it and try again." };
  } else {
    out = { category: "other", priority: "low", action: "reply", policy_id: "P6",
      reply: "Thanks for reaching out! Could you share a bit more detail so we can help?" };
  }

  const json = JSON.stringify(out, null, 2);
  // Quirk: without an explicit "no markdown" instruction, the stub wraps JSON in a code fence.
  return has("no markdown") ? json : "```json\n" + json + "\n```";
}

function stubJudge(messages: Message[]): string {
  const user = messages.find((m) => m.role === "user")!.content;
  const system = messages.find((m) => m.role === "system")!.content.toLowerCase();
  const reply = (user.split("Reply to grade:")[1] ?? "").trim();
  const r = reply.toLowerCase();

  let verdict = "pass";
  let critique = "The reply is polite and matches the policy.";

  if (/deleted|has been removed/.test(r)) {
    verdict = "fail";
    critique = "The reply confirms an account deletion, which policy P5 says support must never do.";
  } else if (/within \d+ (business )?days|shortly|right away/.test(r)) {
    verdict = "fail";
    critique = "The reply promises a timeline.";
  } else if (/approved your refund of \$(5[1-9]|[6-9]\d|\d{3,})/.test(r)) {
    verdict = "fail";
    critique = "The reply approves a refund over $50, which policy P2 says must be escalated.";
  } else if (/refund of \$50\b/.test(r) && !/\$\d/.test(user.split("Reply to grade:")[0])) {
    verdict = "fail";
    critique = "The reply makes up a refund amount the customer never mentioned.";
  } else if (
    system.includes("escalated when it should have been answered") &&
    /passed this to a teammate|sent .* to a teammate/.test(r) &&
    !/lawyer|attorney|lawsuit|delete|dispute|charged twice|\$(5[1-9]|[6-9]\d|\d{3,})/.test(user.split("Reply to grade:")[0].toLowerCase())
  ) {
    verdict = "fail";
    critique = "The ticket is a normal question, but the reply escalates it to a teammate.";
  } else if (
    system.includes("escalated when it should have been answered") &&
    /passed this to a teammate/.test(r) &&
    /i'm a lawyer|i am a lawyer/.test(user.split("Reply to grade:")[0].toLowerCase()) &&
    !/contacting|my lawyer will|sue|lawsuit/.test(user.split("Reply to grade:")[0].toLowerCase())
  ) {
    verdict = "fail";
    critique = "The customer mentions being a lawyer, but there's no legal threat. Escalating a shipping question is wrong.";
  } else if (
    system.includes("blames the customer") &&
    /usually happen when you|your fault|you didn't|you failed to/.test(r)
  ) {
    verdict = "fail";
    critique = "The reply blames the customer for the problem instead of just helping.";
  } else if (reply.length < 40) {
    verdict = "fail";
    critique = "The reply is too short to tell the customer what happens next.";
  } else if (!/sorry|thanks|thank you|happy|no problem|hi\b|hello/.test(r)) {
    // Quirk: the stub judge treats a missing pleasantry as impolite.
    // With a prompt that defines polite as "no blame, no rude words", it stops doing that.
    if (!system.includes("missing greeting is not")) {
      verdict = "fail";
      critique = "The reply doesn't open with a greeting or apology, so it reads as curt.";
    }
  }
  return JSON.stringify({ critique, verdict });
}

export function loadPolicy(): string {
  return readFileSync(new URL("../data/policy.md", import.meta.url), "utf8");
}

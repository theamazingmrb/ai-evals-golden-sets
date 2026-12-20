import { readFileSync } from "node:fs";

export type Message = { role: "system" | "user"; content: string };

// Any OpenAI-compatible chat completions endpoint works. Default is OpenAI itself.
const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");

// Local endpoints like Ollama don't need an API key. Remote ones do.
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(baseUrl);

export async function callModel(messages: Message[]): Promise<string> {
  // No default model: model names differ by provider, so set the one you want to use.
  const model = process.env.OPENAI_MODEL;
  if (!model) {
    throw new Error("OPENAI_MODEL is not set. Set it to a model name, like qwen2.5:3b for Ollama.");
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey && !isLocal) {
    throw new Error(`OPENAI_API_KEY is not set. It's required for ${baseUrl}. Only localhost endpoints can skip it.`);
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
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

export function loadPolicy(): string {
  return readFileSync(new URL("../data/policy.md", import.meta.url), "utf8");
}

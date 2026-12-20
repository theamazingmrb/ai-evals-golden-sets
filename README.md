# AI Evals and Golden Sets

Companion code for the AI Evals and Golden Sets build-along article.

You build a small support-ticket triage helper for a sample online store, then build the evals around it:

- a golden set of 12 tickets with expected behavior
- Level 1 code checks
- a round of error analysis and a second prompt version
- an LLM judge checked against your own labels, with a tuning set and a held-out set
- a side-by-side comparison of two prompt versions

The code calls a real model through the OpenAI chat completions format. The outputs in the article come from `qwen2.5:3b` running locally in Ollama.

## Requirements

Node 22.18 or newer (Node 24 works too). Node runs the `.ts` files directly, so there's no build step. There are no dependencies to install.

You also need a model. `OPENAI_MODEL` is always required. See the three options below.

## Pick a model

**1. Ollama locally.** Free, no API key. Install Ollama from [ollama.com](https://ollama.com), then:

```bash
ollama pull qwen2.5:3b
export OPENAI_BASE_URL=http://localhost:11434/v1
export OPENAI_MODEL=qwen2.5:3b
```

**2. A free-tier OpenAI-compatible API,** such as Groq or the free models on OpenRouter. Sign up, then set the provider's base URL, your key, and a model name from their docs:

```bash
export OPENAI_BASE_URL=<the provider's base URL>
export OPENAI_API_KEY=<your key>
export OPENAI_MODEL=<a model name from the provider's docs>
```

**3. OpenAI directly.** Leave `OPENAI_BASE_URL` unset:

```bash
export OPENAI_API_KEY=<your key>
export OPENAI_MODEL=<a current chat model from OpenAI's docs>
```

`OPENAI_BASE_URL` defaults to `https://api.openai.com/v1`, and a trailing slash is stripped. `OPENAI_API_KEY` is only optional when the base URL points at `localhost` or `127.0.0.1`. The code sends `temperature: 0`, so if your model rejects `temperature`, remove that line in `src/model.ts`.

## Quickstart

```bash
git clone https://github.com/theamazingmrb/ai-evals-golden-sets.git
cd ai-evals-golden-sets

# Try the triage helper on one ticket
node src/triage.ts prompts/triage.v1.txt "Hi, I forgot my password and can't log in. Can you help?"

# Level 1 checks on the golden set
node src/eval.ts prompts/triage.v1.txt
node src/eval.ts prompts/triage.v2.txt

# LLM judge, scored on the tuning set and the held-out set
node src/judge.ts judge.v1.txt
node src/judge.ts judge.v2.txt

# Compare two prompt versions
node src/compare.ts
```

The eval scripts save their results to `results/`, and the judge reads `results/triage.v2.json`, so run `node src/eval.ts prompts/triage.v2.txt` before the judge.

`src/eval.ts` exits with code 1 if any case fails a check. That's expected for `triage.v1.txt`, and it's how CI blocks a broken prompt.

If a model wraps its JSON in markdown fences, run the eval with `--strip-fences`.

Real models don't always give the same answer twice, even at `temperature: 0`. Your numbers will differ from the article, and they can differ between your own runs.

## Sample results

`sample-results/v1.json` and `sample-results/v2.json` are the real outputs from the article, produced by `qwen2.5:3b` in Ollama. If you don't have a model set up yet, you can inspect them. To use them with the judge, copy `sample-results/v2.json` to `results/triage.v2.json`.

## Files

```
data/policy.md             the support policy the helper follows
data/golden.json           12 golden cases with expected category and action
data/labels.json           your pass/fail labels for the v2 replies (tuning set)
data/heldout-labels.json   6 labeled replies the judge isn't tuned on (held-out set)
prompts/triage.v1.txt      first triage prompt
prompts/triage.v2.txt      triage prompt after error analysis
prompts/judge.v1.txt       first judge prompt
prompts/judge.v2.txt       judge prompt after checking it against your labels
sample-results/            real v1 and v2 eval outputs from the article
src/model.ts               callModel, for any OpenAI-compatible endpoint
src/triage.ts              runs one ticket through a prompt
src/eval.ts                Level 1 checks over the golden set
src/judge.ts               judge scoring with TPR and TNR
src/compare.ts             compares two prompt versions case by case
```

## License

MIT

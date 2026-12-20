# AI Evals and Golden Sets

Companion code for the AI Evals and Golden Sets build-along article.

You build a small support-ticket triage helper for a sample online store, then build the evals around it:

- a golden set of 12 tickets with expected behavior
- Level 1 code checks
- a round of error analysis and a second prompt version
- an LLM judge checked against your own labels, with a tuning set and a held-out set
- a side-by-side comparison of two prompt versions

By default the code uses a local stub instead of a real model, so everything runs without an API key. The stub is not a language model. It's a set of keyword rules that acts like one, so you can see the evals catch real failures for free.

## Requirements

Node 22.18 or newer (Node 24 works too). Node runs the `.ts` files directly, so there's no build step. There are no dependencies to install.

## Quickstart (stub mode)

```bash
git clone https://github.com/theamazingmrb/ai-evals-golden-sets.git
cd ai-evals-golden-sets

# Try the triage helper on one ticket
node src/triage.ts prompts/triage.v1.txt "Hi, I forgot my password and can't log in. Can you help?"

# Level 1 checks on the golden set
node src/eval.ts prompts/triage.v1.txt
node src/eval.ts prompts/triage.v1.txt --strip-fences
node src/eval.ts prompts/triage.v2.txt

# LLM judge, scored on the tuning set and the held-out set
node src/judge.ts judge.v1.txt
node src/judge.ts judge.v2.txt

# Compare two prompt versions
node src/compare.ts
```

The eval scripts save their results to `results/`, and the judge reads `results/triage.v2.json`, so run `node src/eval.ts prompts/triage.v2.txt` before the judge.

`src/eval.ts` exits with code 1 if any case fails a check. That's expected for `triage.v1.txt`, and it's how CI blocks a broken prompt.

## Run against a real model

```bash
export OPENAI_API_KEY=your-key
export OPENAI_MODEL=your-model
node src/eval.ts prompts/triage.v2.txt
```

Both variables are required. If `OPENAI_API_KEY` is set without `OPENAI_MODEL`, the code stops with an error. Pick a current chat model from OpenAI's docs. The code sends `temperature: 0`, so if your model rejects `temperature`, remove that line in `src/model.ts`.

Your numbers will be different from the stub output in the article. To force stub mode even when a key is set, add `--stub`.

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
src/model.ts               callModel, plus the local stub
src/triage.ts              runs one ticket through a prompt
src/eval.ts                Level 1 checks over the golden set
src/judge.ts               judge scoring with TPR and TNR
src/compare.ts             compares two prompt versions case by case
```

## License

MIT

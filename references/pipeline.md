# Pipeline Reference

## Workflow

CPP Supply Hub turns broad X/Twitter discovery into a cleaner creator CRM pipeline:

1. Collect campaign-relevant posts from keyword search, official-account timelines, or curated source lists.
2. Normalize author identities, post URLs, engagement fields, evidence text, and campaign labels.
3. Exclude official brand accounts and obvious duplicates.
4. Pre-dedupe against existing mentions, creators, Outreach rows, and the CPP roster.
5. Score creators by creator-owned AI creative evidence, not by campaign mention alone.
6. Produce dry-run plans for `Mentions_Raw`, `Creator_CRM`, `Outreach_Queue`, and optional `Scoring_Rules`.
7. Apply writes only after the operator reviews compact summaries and authorizes the write.
8. Run CPP dedupe after Outreach changes so existing CPP creators are not treated as cold leads.

## Bundled Scripts

The scripts default to dry-run and write summaries under `outputs/cpp_supply_hub/` unless `--out-dir` or `OUT_DIR` is set.

- `scripts/import_run_a_b_to_feishu.mjs`
  - Inputs: `--run-a <raw.json>`, repeated `--run-b <raw.json>`, or Apify dataset IDs with `--run-a-dataset` / repeated `--run-b-dataset`.
  - Optional campaign input: `--campaign-config <config.json>`.
  - Dry-run outputs: `import_run_a_b_summary.json` plus per-table plans under `import_run_a_b_plan/`.
  - Apply writes: `Mentions_Raw`, `Creator_CRM`, `Outreach_Queue`, and optionally `Scoring_Rules`.
  - Safety: no Feishu/Lark writes unless `--apply` is present.
  - Pre-dedupe: reads or reuses a snapshot of existing `Mentions_Raw`, `Creator_CRM`, `Outreach_Queue`, and CPP identities before building write plans.
  - Compact output: writes `run_manifest.json` and prints only the manifest path plus compact manifest.
  - Cache/snapshot: writes `import_run_a_b_plan/dedupe_snapshot.json`; pass it back with `--dedupe-snapshot <path>` for repeat dry-runs/apply without re-reading the CRM.
  - Scoring rules: does not write static `Scoring_Rules` by default. Use `--write-scoring-rules` only when intentionally seeding or updating rules.
- `scripts/homepage_backfill_score.mjs`
  - Inputs: `--raw <homepage_raw.json>` or `--dataset <dataset_id>`.
  - Optional inputs: `--official-summary <run_b_summary.json>` and `--crm-records <crm_snapshot.json>`.
  - Optional campaign input: `--campaign-config <config.json>`.
  - Dry-run outputs: `homepage_backfill_summary.json` with planned `Creator_CRM` patches.
  - Apply writes: only updates matched `Creator_CRM` records.
- `scripts/cpp_outreach_dedupe.mjs`
  - Inputs: CPP roster sheet and `Outreach_Queue`.
  - Dry-run outputs: `cpp_outreach_dedupe_summary.json`.
  - Apply writes: only strong email/handle matches in `Outreach_Queue`.

## Standard Output Review

Before applying any write, review `run_manifest.json` first:

- Input source counts and raw item counts.
- Campaign id, brand, platform, and run stage.
- Planned table writes or patches.
- Pre-dedupe counts.
- Priority distribution across A/B/C/D/X.
- Name-only CPP matches, which must remain review-only.
- Any missing dataset, auth, schema, or CRM access errors.

After writing any `Outreach_Queue` rows, review the CPP dedupe summary before considering the import complete.

## Pre-Dedupe Policy

Discovery import applies these checks before creating write plans:

- `Mentions_Raw`: skip rows whose dedupe key already exists.
- `Creator_CRM`: skip creator creation when email or X/Twitter handle already exists in the CRM.
- `Outreach_Queue`: skip outreach creation when email or X/Twitter handle already exists in Outreach.
- CPP roster: do not boost or overwrite CRM scoring. If a new Outreach candidate strongly matches CPP by email or X handle, create or update the Outreach row as `X / Already CPP`.
- Name-only CPP matches are not auto-marked.

Use the generated `dedupe_snapshot.json` to repeat the exact same dry-run/apply plan cheaply. Refresh the snapshot for a new campaign run or whenever the underlying CRM or CPP roster may have changed.

## Token-Efficient Operation

- Read `run_manifest.json` before `import_run_a_b_summary.json`.
- Do not load raw scraper JSON unless investigating parsing or scoring.
- Do not load full CRM record dumps into chat; let scripts build snapshots and report counts.
- Reuse `--dedupe-snapshot` between dry-run and apply when the user approves the same plan.
- Keep `SKILL.md` as routing and hard rules; load references only for the specific action.

## Scoring Rules

- `Creator_CRM` scoring is creator-first. Do not use campaign usage, target brand mentions, competitor mentions, CPP mentions, or official account retweets as direct score/priority boosts.
- Campaign behavior and competitor AI creative behavior remain useful for discovery, review sampling, and outreach context.
- `Mentions_Raw` should avoid per-brand confidence field names; use campaign evidence and generic evidence labels instead.
- `CPP` and `Creative Partner Program` are relationship/status signals, not creator quality boosts.
- CPP status is handled by Outreach dedupe/status, not by increasing `Creator_CRM` quality score.
- Official quote/retweet backing does not force priority minimum B.
- Keep original `Creator_CRM` score as the quality signal; use Outreach status/priority to suppress inappropriate new-lead outreach.

## Evidence Policy

Use two evidence surfaces:

- Profile identity text: `bio + name + handle`.
- Homepage post text: recent posts plus pinned post when available.

Evidence weighting:

- Original AI video is the strongest positive signal.
- Original AI image work is useful but lower-weighted than video.
- Self-retweets authored by the same creator can count as creator-owned evidence; external retweets remain repost evidence.
- CPP or partner-program language strengthens review priority only when paired with creator-owned AI creative evidence.
- Product/company/official pages are Reject unless the profile clearly represents an individual creator, creator studio, CPP member, or creative team.
- Business-building, faceless automation, scalable content business, growth, and monetization language are hard negatives unless there is clear personal creator/filmmaker evidence.
- Repost-heavy profiles should be judged by whether they also have creator-owned original AI creative evidence, not by repost count alone.
- If recent/pinned evidence shows no AI-video or AI-creative relevance, reject or downgrade even when older keyword evidence looked promising.

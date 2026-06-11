---
name: cpp-supply-hub
description: Use whenever the user mentions CPP Supply Hub, Higgsfield or other X/Twitter AI video competitor creator discovery, creator mining, creator sourcing, AI 创作者挖掘, 达人挖掘, KOL/influencer leads, creator CRM, 竞品创作者 CRM, CRM 字段/表结构, Feishu/Lark Creator_CRM, Mentions_Raw, Outreach_Queue, Scoring_Rules, Apify X/Twitter lead collection, homepage backfill scoring, official-account quote/retweet prioritization, CPP list dedupe, or marking existing CPP creators in Outreach. Trigger even if the user only says “CRM”, “创作者池”, “触达队列”, “homepage 回溯”, “官方转推/引用”, “AI CPP 去重”, or names an AI video competitor such as Runway, Kling, Pika, Luma, Sora, Veo, Seedance, Wan in a creator acquisition context.
---

# CPP Supply Hub

Use this skill to build and maintain an X/Twitter-based creator supply workflow for CPP-style recruiting. It supports broad creator discovery, CRM import planning, creator-first scoring, homepage evidence backfill, Outreach queue preparation, and CPP roster dedupe.

## Required Setup

- Feishu/Lark Base token, table names, and spreadsheet tokens must be provided by the operator through environment variables or CLI arguments.
- Expected CRM tables: `Keyword_Seeds`, `Source_Config`, `Mentions_Raw`, `Creator_CRM`, `Outreach_Queue`, and `Scoring_Rules`.
- Optional CPP roster source: a sheet or CSV with at least name/email/social-profile fields.
- Never write API keys, app secrets, document tokens, Base IDs, table IDs, sheet IDs, or private dataset IDs into the skill files.

## Hard Rules

- Default to dry-run before any Feishu/Lark write.
- Keep `Creator_CRM` creator-first. Do not score creators by one campaign's usage field alone.
- Separate candidate scoring from formal CRM rule updates. Only update `Scoring_Rules` or rebuild `Outreach_Queue` when the user explicitly asks.
- Discovery import must pre-dedupe against existing `Mentions_Raw`, `Creator_CRM`, `Outreach_Queue`, and the CPP roster before building write plans.
- Strong CPP email or X-handle matches can suppress new outreach by marking `Outreach_Queue` as `X / Already CPP`; name-only matches are review-only.
- After any `Outreach_Queue` write, run CPP dedupe in dry-run mode first and apply strong marks only when authorized.
- Keep the workflow X-only unless the user explicitly changes the sourcing strategy.

## Scoring Standard

Use creator-owned evidence as the center of the scoring decision:

- Read profile identity text (`bio + name + handle`) and homepage post text (`recent posts + pinned post` when available).
- Strong evidence: original AI video work, long or high-quality AI video projects, repeated creator-owned AI creative output, and clear creator/filmmaker/studio identity.
- Medium evidence: original AI image work, AI creative workflow posts, credible CPP/partner-program signals, competitor/tool creative evidence, and industry-resource signals paired with original work.
- Weak evidence: AI news, tool commentary, reposted competitor content, or generic AI topic posting without creator-owned output.
- Negative evidence: official product/company accounts, non-AI domains, spam/growth/faceless automation, adult/crypto risk, all-repost accounts, or business pages without clear creator evidence.

Priority tiers:

- `A`: high-frequency original AI video plus strong quality, long-form, CPP, or partnership evidence.
- `B`: repeated original AI creative output or strong CPP/competitor creator evidence, but weaker than A on quality, frequency, or reach.
- `C`: at least one valid original AI creative signal with limited frequency, quality, or audience evidence.
- `D`: AI-video-adjacent information, tool/news/repost behavior, or weak AI creative relevance without reliable original creator evidence.
- `Reject`: no effective AI creative relevance, hard-negative domain, product/company-only identity, spam/growth profile, or all-repost behavior.

Manual review is required when metadata cannot prove whether a post is creator-owned, when downloaded/re-uploaded content looks original, or when profile text conflicts with homepage evidence.

## Entry Points

Discovery import:

```bash
node <skill-dir>/scripts/import_run_a_b_to_feishu.mjs \
  --campaign-config /path/to/campaign.json \
  --run-a /path/to/run_a_raw.json \
  --run-b /path/to/run_b_raw.json
```

Apply with `--apply` only after reviewing `run_manifest.json`.

Homepage backfill:

```bash
node <skill-dir>/scripts/homepage_backfill_score.mjs \
  --campaign-config /path/to/campaign.json \
  --raw /path/to/homepage_raw.json
```

CPP dedupe:

```bash
node <skill-dir>/scripts/cpp_outreach_dedupe.mjs
```

## What To Read

- `references/pipeline.md`: standard workflow, summaries, dedupe snapshot/cache, and scoring policy.
- `references/campaign-config.md`: required before running a new competitor or brand campaign.
- `references/cpp-dedupe.md`: required before changing CPP matching behavior.
- `references/feishu.md`: required before changing Feishu/Lark schema or field mapping.

## Output Contract

Prefer compact summaries:

- `run_manifest.json`: small operator-facing run summary.
- `import_run_a_b_summary.json`: full audit summary.
- `import_run_a_b_plan/dedupe_snapshot.json`: reusable identity snapshot for repeat dry-runs or apply.

Avoid loading raw scraper JSON or full Feishu/Lark record dumps into context unless debugging a specific record-level issue.

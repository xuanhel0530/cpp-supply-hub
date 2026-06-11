# CPP Supply Hub

CPP Supply Hub is a creator CRM skill for discovering AI video creators from X/Twitter, preparing CRM import plans, scoring creator priority, and deduping existing CPP creators before outreach.

It is designed for creator recruiting workflows where teams need to turn broad public creator signals into a cleaner CRM supply pipeline.

## What It Does

- Discovers creator candidates from X/Twitter data exports or scraper outputs
- Scores creators into `A`, `B`, `C`, `D`, or `Reject` priority tiers
- Separates creator quality from campaign-specific usage signals
- Prepares dry-run plans before writing to CRM tables
- Backfills homepage evidence from recent and pinned posts
- Dedupes existing CPP creators before Outreach
- Keeps `Outreach_Queue` as a derived queue that should be updated only with explicit approval

## Repository Structure

```text
.
├── SKILL.md
├── agents/
├── configs/
├── references/
└── scripts/
```

- `SKILL.md`: main skill instructions, trigger conditions, hard rules, and scoring standard
- `agents/openai.yaml`: display metadata for the skill
- `configs/`: example campaign configuration
- `references/`: deeper workflow, CRM, campaign, and CPP dedupe notes
- `scripts/`: reusable automation scripts for import planning, homepage backfill, and CPP dedupe

## Setup

Provide your own workspace-specific credentials and table settings through environment variables or CLI arguments.

Typical environment variables:

```bash
export FEISHU_BASE_TOKEN="your_base_token"
export CPP_SPREADSHEET_TOKEN="your_cpp_roster_sheet_token"
export CPP_RANGE="Sheet1!A1:Z1000"
export APIFY_TOKEN="your_apify_token"
```

Do not hardcode secrets, private document IDs, private dataset IDs, or scraped data into this repository.

## Usage

Discovery import dry-run:

```bash
node scripts/import_run_a_b_to_feishu.mjs \
  --campaign-config configs/higgsfield.json \
  --run-a /path/to/search_results.json \
  --run-b /path/to/official_timeline.json
```

Homepage backfill dry-run:

```bash
node scripts/homepage_backfill_score.mjs \
  --campaign-config configs/higgsfield.json \
  --raw /path/to/homepage_posts.json
```

CPP Outreach dedupe dry-run:

```bash
node scripts/cpp_outreach_dedupe.mjs
```

Add `--apply` only after reviewing the generated summary files.

## Scoring Philosophy

The skill is creator-first:

- Original AI video work is the strongest positive signal.
- Original AI image work is useful but lower-weighted than video.
- CPP or partner-program language strengthens priority only when paired with creator-owned AI creative evidence.
- Official product/company accounts, spam/growth profiles, faceless automation, and all-repost accounts should be rejected or sent to manual review.
- Campaign mentions and official retweets are useful discovery context, but should not directly inflate creator quality scores.

## Compliance Notice

This project provides a workflow template for creator CRM sourcing and scoring. Users are responsible for ensuring that their use of third-party platforms, APIs, scraping tools, and collected data complies with applicable laws, platform terms, privacy rules, and data processing requirements.

This repository does not include API keys, private datasets, scraped data, or authorization to access any third-party service. Do not use this project to bypass platform restrictions, distribute scraped datasets, train models on platform content without permission, or perform spammy or unauthorized outreach.

## License

MIT License. See [LICENSE](LICENSE).

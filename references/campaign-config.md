# X Campaign Config

Use campaign config when running the same X creator CRM pipeline for another AI video competitor.

The pipeline is intentionally X-only for now. Do not add TikTok/YouTube/Instagram abstractions unless the user changes the strategy.

## Minimal Config

```json
{
  "id": "runway",
  "brand": "Runway",
  "platform": "X",
  "officialHandles": ["runwayml"],
  "targetTerms": ["runway", "runwayml", "runway gen-4"],
  "strongUsageTerms": ["made with runway", "generated with runway", "created with runway"],
  "hashtags": ["#runwayml"],
  "competitors": ["higgsfield", "kling", "pika", "luma", "sora", "veo", "seedance", "wan"],
  "aiCreativeTerms": ["ai video", "ai film", "prompt", "workflow", "cinematic", "video generation"],
  "collaboration": {
    "defaultA": "Paid collab",
    "defaultB": "Credits",
    "officialBackedAngle": "提及 {brand} 官方曾引用/转发其内容，邀请试用并共创",
    "keywordAngle": "引用其 {brand} 相关作品，邀请试用并给 credits"
  },
  "tables": {
    "mentions": "Mentions_Raw",
    "creators": "Creator_CRM",
    "outreach": "Outreach_Queue",
    "scoringRules": "Scoring_Rules"
  }
}
```

## Field Meaning

- `id`: stable lowercase campaign key used in run logs and output summaries.
- `brand`: display name used in evidence labels, scoring notes, and outreach angles.
- `officialHandles`: X handles for official brand accounts. These are excluded as creator candidates.
- `targetTerms`: terms that indicate the content is about the campaign brand/tool.
- `strongUsageTerms`: high-confidence usage phrases such as "made with <brand>". These are stored as campaign evidence in `Mentions_Raw`, not as creator-level scoring fields in `Creator_CRM`.
- `hashtags`: campaign hashtags to count as evidence.
- `competitors`: adjacent AI video tools used for competitor comparison and migration-potential scoring.
- `aiCreativeTerms`: generic AI creative/video terms for homepage backfill scoring.
- `collaboration`: default outreach recommendations and angles. Use `{brand}` as a placeholder.
- `tables`: Feishu Base table names. Keep these unchanged unless the workspace creates separate tables per campaign.

## Creator CRM Scoring Policy

Keep `Creator_CRM` creator-first:

- Do not store per-campaign usage fields such as `是否已使用 <brand>` or `<brand> 使用置信度`.
- Do not use target brand usage, competitor usage, CPP mentions, or official retweets as direct score/priority boosts.
- Use campaign evidence for discovery, sampling, and outreach context in `Mentions_Raw`, `Outreach_Queue`, and run summaries.
- Score creators by content quality, AI creative activity, social post data, engagement, brand safety, contactability, and commercial signals.

## Recommended Process

1. Copy `configs/higgsfield.json` to a new local config file, for example `outputs/configs/runway.json`.
2. Replace brand, official handles, target terms, strong usage phrases, hashtags, and competitors.
3. Run discovery import with `--campaign-config /path/to/config.json` in dry-run mode.
4. Review `run_manifest.json`: planned counts, pre-dedupe skips, CPP marks, priority distribution, and top creators.
5. Apply only after the user confirms the dry-run. Reuse the generated `import_run_a_b_plan/dedupe_snapshot.json` with `--dedupe-snapshot` if applying the same plan.

## Run Log Standard

Every campaign summary should include:

- `campaign.id`
- `campaign.brand`
- `campaign.platform`
- `runLog.stage`
- input file or dataset IDs
- raw item counts
- planned writes or patches
- pre-dedupe skipped counts and CPP marks
- priority counts
- top creators
- whether Feishu was written

Keep local raw files and summary files when possible; they make sampling and false-positive review much easier.

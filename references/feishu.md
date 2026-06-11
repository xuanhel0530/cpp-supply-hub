# Feishu/Lark Reference

## Required Inputs

Provide workspace-specific identifiers through environment variables or CLI arguments. Do not hardcode them in the skill:

- `FEISHU_BASE_TOKEN`
- table names or table IDs for `Keyword_Seeds`, `Source_Config`, `Mentions_Raw`, `Creator_CRM`, `Outreach_Queue`, and `Scoring_Rules`
- optional CPP roster spreadsheet token and range

## CLI

Verify bot access with the workspace's standard Lark/Feishu CLI auth flow before writing records.

Use the table-list and sheet-info commands for access checks before bulk reads or writes. Keep tokens in environment variables or local secret storage, not in repo files.

## Read Patterns

- Request JSON output when scripts parse records.
- Build compact local snapshots instead of exposing full record dumps to chat.
- Check table schema before writing optional fields.
- Use generic campaign evidence fields instead of per-brand confidence columns unless the CRM schema explicitly requires them.

## Safety

- Do not print app secrets.
- Do not write secrets, document tokens, Base IDs, table IDs, sheet IDs, or private dataset IDs into the skill.
- Use dry-run before writes.
- Respect CLI high-risk confirmations.
- If tool update notices appear, finish the requested work first, then tell the user.

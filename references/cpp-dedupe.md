# CPP Dedupe Reference

## CPP Roster Shape

The CPP roster may come from a spreadsheet, CSV, or CRM export. It should include as many of these fields as possible:

- name
- email
- X/Twitter profile URL or handle
- other social profile URLs
- optional aliases or portfolio domains

Spreadsheet cells may contain rich URL objects rather than plain strings. Parsers should recursively extract `text` and `link` from cell objects and arrays, then normalize X handles case-insensitively.

## Matching Policy

Auto-update `Outreach_Queue` only for strong matches:

- Email appears in both CPP roster and Outreach fields.
- X/Twitter handle appears in both CPP roster and Outreach profile/evidence fields.

Name-only matches are review-only because same-name creator collisions are too likely.

Do not tag or overwrite `Creator_CRM` only because a creator appears in CPP. Keep CPP status handling in Outreach unless the user explicitly requests a different CRM schema.

## Outreach Update Patch

For automatic matches:

```json
{
  "优先级": "X",
  "触达状态": "Already CPP",
  "备注": "append CPP roster matched by <reason>: <value>; <date>"
}
```

If an action/next-step field exists, set it to `跳过触达 / CPP关系维护`. Do not write fields that are absent from the current `Outreach_Queue` schema.

Never delete Outreach rows during dedupe. Keep rows for audit/history.

Rows marked `X` should stay in `Outreach_Queue` unless the user explicitly asks to archive or remove them.

When new X handles, profile URLs, aliases, or portfolio domains appear in the CPP roster, revisit whether they should become strong match keys.

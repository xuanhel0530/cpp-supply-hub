#!/usr/bin/env node
import path from "node:path";
import {
  DEFAULT_BASE_TOKEN,
  DEFAULT_OUT_DIR,
  commercialSignals,
  contactChannels,
  contactInfo,
  counts,
  feishuDate,
  fetchApifyDataset,
  handleOf,
  includesAnyTerm,
  listAllBaseRecords,
  loadCampaignConfig,
  norm,
  parseArgs,
  priority,
  readJson,
  runLark,
  textOf,
  writeJson,
  mediaCount,
} from "./creator_pipeline_utils.mjs";

const args = parseArgs();
const apply = Boolean(args.apply);
const baseToken = args["base-token"] || process.env.FEISHU_BASE_TOKEN || DEFAULT_BASE_TOKEN;
const outDir = args["out-dir"] || process.env.OUT_DIR || DEFAULT_OUT_DIR;
const campaign = await loadCampaignConfig(args["campaign-config"] || process.env.CAMPAIGN_CONFIG || "");
const datasetId = args.dataset || process.env.HOMEPAGE_DATASET_ID || "";
const rawPath = args.raw || process.env.HOMEPAGE_RAW_PATH || "";
const officialSummaryPath = args["official-summary"] || process.env.OFFICIAL_SUMMARY_PATH || "";
const crmSnapshotPath = args["crm-records"] || process.env.CRM_RECORDS_PATH || "";

if (!baseToken && !crmSnapshotPath) throw new Error("Provide --base-token, set FEISHU_BASE_TOKEN, or pass --crm-records.");

const re = {
  cpp: /\bCPP\b|creative partner program/i,
};

function authorOf(item = {}) {
  return item.author || {};
}

function loadOfficialBacked(summary = {}) {
  const rows = summary.topNonOfficialCreators || [];
  return new Set(rows.map((row) => norm(row.sourceAuthor || row.handle || row.account)).filter(Boolean));
}

function rowToFields(record) {
  if (record.fields && record.row) return Object.fromEntries(record.fields.map((field, index) => [field, record.row[index]]));
  return record.fields || {};
}

function firstCell(value) {
  return Array.isArray(value) ? value[0] : value;
}

function analyzeGroup(handle, items, officialBacked) {
  const author = authorOf(items[0]);
  const backed = officialBacked.has(norm(handle));
  let targetMentions = 0;
  let competitorMentions = 0;
  let cppMentions = 0;
  let aiCreativePosts = 0;
  let mediaPosts = 0;
  let totalEngagement = 0;
  let totalViews = 0;
  const allText = [];

  for (const item of items) {
    const text = textOf(item);
    allText.push(text);
    if (includesAnyTerm(text, campaign.targetTerms)) targetMentions += 1;
    if (includesAnyTerm(text, campaign.competitors)) competitorMentions += 1;
    if (re.cpp.test(text)) cppMentions += 1;
    if (includesAnyTerm(text, campaign.aiCreativeTerms) || includesAnyTerm(text, campaign.targetTerms) || includesAnyTerm(text, campaign.competitors)) aiCreativePosts += 1;
    if (mediaCount(item) > 0) mediaPosts += 1;
    const c = counts(item);
    totalEngagement += c.likes + c.replies + c.reposts + c.quotes;
    totalViews += c.views;
  }

  const posts = items.length;
  const followers = Number(author.followers_count ?? author.followers ?? author.normal_followers_count ?? 0);
  const mediaRate = posts ? mediaPosts / posts : 0;
  const aiRate = posts ? aiCreativePosts / posts : 0;
  const avgViews = posts ? Math.round(totalViews / posts) : 0;
  const avgEngagement = posts ? totalEngagement / posts : 0;
  const engagementRate = followers ? Number((avgEngagement / followers).toFixed(4)) : 0;
  const channels = contactChannels(author);
  const commercial = commercialSignals(allText.join("\n"), author);

  const activityScore = Math.round(aiRate * 30 + mediaRate * 15);
  const followerScore = Math.min(10, followers / 20000);
  const engagementScore = Math.min(10, avgEngagement / 50);
  const commercialScore = commercial.includes("无明显商业化") ? 0 : 10;
  const contactScore = channels.includes("Unknown") ? 0 : 10;
  const consistencyScore = Math.min(15, posts / 2);
  const score = Math.min(100, Math.round(activityScore + followerScore + engagementScore + commercialScore + contactScore + consistencyScore));
  const candidatePriority = priority(score);

  return {
    handle,
    posts,
    followers,
    mediaPosts,
    aiCreativePosts,
    targetMentions,
    higgsfieldMentions: campaign.id === "higgsfield" ? targetMentions : 0,
    competitorMentions,
    cppMentions,
    avgViews,
    avgEngagement: Math.round(avgEngagement),
    engagementRate,
    channels,
    contactInfo: contactInfo(author),
    commercial,
    score,
    priority: candidatePriority,
    backed,
    quality: Math.min(100, Math.round(activityScore + mediaRate * 20 + (cppMentions ? 10 : 0))),
    conversion: Math.min(100, 50 + competitorMentions * 5 + cppMentions * 12 + (backed ? 10 : 0) + (commercial.includes("无明显商业化") ? 0 : 10)),
    note: `homepage_backfill ${feishuDate()}: campaign=${campaign.id}; brand=${campaign.brand}; posts=${posts}; target_mentions=${targetMentions}; competitors=${competitorMentions}; CPP=${cppMentions}; ai_creative=${aiCreativePosts}; media=${mediaPosts}; official_backed=${backed ? "yes" : "no"}`,
  };
}

async function loadRaw() {
  if (rawPath) return { raw: await readJson(rawPath), rawSource: { type: "file", rawPath } };
  if (!datasetId) throw new Error("Provide --raw local JSON or --dataset Apify dataset id.");
  const raw = await fetchApifyDataset(datasetId);
  const outputRawPath = path.join(outDir, `homepage_backfill_${datasetId}_raw.json`);
  await writeJson(outputRawPath, raw);
  return { raw, rawSource: { type: "dataset", datasetId, rawPath: outputRawPath } };
}

async function loadCrmRecords() {
  if (crmSnapshotPath) {
    const snapshot = await readJson(crmSnapshotPath);
    const records = Array.isArray(snapshot) ? snapshot : (snapshot.rows || []).map((row, index) => ({
      id: row.record_id || `snapshot-${index + 1}`,
      fields: snapshot.fields || [],
      row,
    }));
    return { records, source: { type: "file", crmSnapshotPath, count: records.length } };
  }
  const records = await listAllBaseRecords(baseToken, campaign.tables.creators);
  return { records, source: { type: "feishu", baseSource: "provided", table: campaign.tables.creators, count: records.length } };
}

const officialBacked = officialSummaryPath ? loadOfficialBacked(await readJson(officialSummaryPath)) : new Set();
const [{ raw, rawSource }, { records: crmRecords, source: crmSource }] = await Promise.all([loadRaw(), loadCrmRecords()]);

const grouped = new Map();
for (const item of raw) {
  const handle = handleOf(item);
  if (!handle) continue;
  if (!grouped.has(handle)) grouped.set(handle, []);
  grouped.get(handle).push(item);
}

const analyses = [...grouped.entries()]
  .map(([handle, items]) => analyzeGroup(handle, items, officialBacked))
  .sort((a, b) => b.score - a.score);

const crmByHandle = new Map();
for (const record of crmRecords) {
  const fields = rowToFields(record);
  const handle = norm(firstCell(fields["姓名/账号"] || fields["账号"] || fields.Name));
  if (!handle) continue;
  if (!crmByHandle.has(handle)) crmByHandle.set(handle, []);
  crmByHandle.get(handle).push({ id: record.id || record.record_id, fields });
}

const updates = [];
for (const analysis of analyses) {
  const recordsForHandle = crmByHandle.get(norm(analysis.handle)) || [];
  for (const record of recordsForHandle) {
    const patch = {
      "近10条平均播放": analysis.avgViews,
      "互动率": analysis.engagementRate,
      "内容质量评分": analysis.quality,
      "商业化迹象": analysis.commercial,
      "可联系渠道": analysis.channels,
      "联系信息": analysis.contactInfo,
      "转化可能性": analysis.conversion,
      "总分": analysis.score,
      "优先级": analysis.priority,
      "触达状态": analysis.priority === "A" || analysis.priority === "B" ? "Queued" : "Watch",
      "下一步动作": analysis.priority === "A" || analysis.priority === "B" ? "主页回溯通过，人工复核后触达" : "主页回溯后降为观察",
      "最近跟进日期": feishuDate(),
      "备注": analysis.note,
    };
    updates.push({ id: record.id, handle: analysis.handle, analysis, patch });
  }
}

const applied = [];
if (apply) {
  for (const update of updates) {
    await runLark([
      "base", "+record-upsert",
      "--base-token", baseToken,
      "--table-id", campaign.tables.creators,
      "--record-id", update.id,
      "--json", JSON.stringify(update.patch),
      "--as", "bot",
    ]);
    applied.push(update.id);
  }
}

const priorityCounts = analyses.reduce((acc, analysis) => {
  acc[analysis.priority] = (acc[analysis.priority] || 0) + 1;
  return acc;
}, {});

const summary = {
  generatedAt: new Date().toISOString(),
  mode: apply ? "apply" : "dry-run",
  campaign,
  runLog: {
    campaignId: campaign.id,
    brand: campaign.brand,
    platform: campaign.platform,
    stage: "homepage_backfill",
    wroteToFeishu: apply,
  },
  baseSource: baseToken ? "provided" : "not-used",
  outDir,
  rawSource,
  crmSource,
  rawItems: raw.length,
  handlesAnalyzed: analyses.length,
  crmRecordsMatched: updates.length,
  crmRecordsUpdated: applied.length,
  priorityCounts,
  cppHandles: analyses.filter((analysis) => analysis.cppMentions > 0).map((analysis) => ({ handle: analysis.handle, cppMentions: analysis.cppMentions, score: analysis.score, priority: analysis.priority })),
  competitorHeavy: analyses.filter((analysis) => analysis.competitorMentions >= 3).slice(0, 20).map((analysis) => ({ handle: analysis.handle, competitorMentions: analysis.competitorMentions, targetMentions: analysis.targetMentions, score: analysis.score, priority: analysis.priority })),
  top20: analyses.slice(0, 20),
  plannedUpdates: updates.map((update) => ({ recordId: update.id, handle: update.handle, patch: update.patch })),
};

const summaryPath = await writeJson(path.join(outDir, "homepage_backfill_summary.json"), summary);
console.log(JSON.stringify({ summaryPath, ...summary }, null, 2));

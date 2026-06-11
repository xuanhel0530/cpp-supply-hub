#!/usr/bin/env node
import path from "node:path";
import {
  DEFAULT_BASE_TOKEN,
  DEFAULT_OUT_DIR,
  buildCppRoster,
  buildRecordIdentityIndex,
  cellText,
  clip,
  confidence,
  contactChannels,
  emailsFromText,
  evidence,
  feishuDate,
  fetchApifyDataset,
  findIdentityMatch,
  getQuoted,
  getRetweeted,
  handlesFromText,
  hasMedia,
  larkBatchCreate,
  listAllBaseRecords,
  listArg,
  loadCampaignConfig,
  norm,
  normalizeXHandle,
  officialHandleSet,
  parseArgs,
  readCppSheet,
  priority,
  readJson,
  recordFieldsObject,
  totalScore,
  vertical,
  commercialSignals,
  writeJson,
} from "./creator_pipeline_utils.mjs";

const args = parseArgs();
const apply = Boolean(args.apply);
const baseToken = args["base-token"] || process.env.FEISHU_BASE_TOKEN || DEFAULT_BASE_TOKEN;
const outDir = args["out-dir"] || process.env.OUT_DIR || DEFAULT_OUT_DIR;
const planDir = path.join(outDir, "import_run_a_b_plan");
const tmpDir = path.join(planDir, "feishu_batches");
const campaign = await loadCampaignConfig(args["campaign-config"] || process.env.CAMPAIGN_CONFIG || "");
const officialHandles = officialHandleSet(campaign);
const runAPaths = [...listArg(args["run-a"]), ...listArg(process.env.RUN_A_PATHS)];
const runBPaths = [...listArg(args["run-b"]), ...listArg(process.env.RUN_B_PATHS)];
const runADatasets = [...listArg(args["run-a-dataset"]), ...listArg(process.env.RUN_A_DATASETS)];
const runBDatasets = [...listArg(args["run-b-dataset"]), ...listArg(process.env.RUN_B_DATASETS)];
const today = feishuDate(new Date());
const cppSpreadsheetToken = args["cpp-spreadsheet-token"] || process.env.CPP_SPREADSHEET_TOKEN || "";
const cppRange = args["cpp-range"] || process.env.CPP_RANGE || "";

if (!baseToken) throw new Error("Provide --base-token or set FEISHU_BASE_TOKEN before reading or writing CRM records.");
if (!cppSpreadsheetToken || !cppRange) throw new Error("Provide --cpp-spreadsheet-token and --cpp-range, or set CPP_SPREADSHEET_TOKEN and CPP_RANGE.");

function getItemAuthor(item = {}) {
  return norm(item.author?.userName || item.author?.screen_name || item.author?.username);
}

function itemUrl(item = {}) {
  const author = item.author?.userName || item.author?.screen_name || item.author?.username || "";
  return item.url || item.twitterUrl || (author && item.id ? `https://x.com/${author}/status/${item.id}` : "");
}

function getFollowers(item = {}) {
  return Number(item.author?.followers ?? item.author?.followers_count ?? item.author?.normal_followers_count ?? 0);
}

function getViews(item = {}) {
  return Number(item.viewCount ?? item.view_count ?? 0);
}

function engagement(item = {}) {
  return Number(item.likeCount ?? item.favorite_count ?? 0) +
    Number(item.replyCount ?? item.reply_count ?? 0) +
    Number(item.retweetCount ?? item.retweet_count ?? 0) +
    Number(item.quoteCount ?? item.quote_count ?? 0);
}

function serializeIndex(index = {}) {
  return {
    handles: [...(index.handles || [])],
    emails: [...(index.emails || [])],
    names: [...(index.names || [])],
  };
}

function hydrateIndex(raw = {}) {
  return {
    handles: new Set(raw.handles || []),
    emails: new Set(raw.emails || []),
    names: new Set(raw.names || []),
    items: raw.items || [],
  };
}

function creatorIdentity(creator = {}) {
  const combined = [creator.handle, creator.profile, creator.evidenceUrl, creator.text].join(" ");
  return {
    name: norm(creator.handle || creator.name),
    emails: [...new Set(emailsFromText(combined))],
    handles: [...new Set([normalizeXHandle(creator.handle), ...handlesFromText(creator.profile), ...handlesFromText(creator.evidenceUrl)].filter(Boolean))],
  };
}

async function buildDedupeSnapshot() {
  const snapshotPath = args["dedupe-snapshot"] || process.env.DEDUPE_SNAPSHOT;
  if (snapshotPath) {
    const raw = await readJson(snapshotPath);
    return {
      path: snapshotPath,
      source: "file",
      existingMentions: { keys: new Set(raw.existingMentions?.keys || []) },
      existingCrm: hydrateIndex(raw.existingCrm),
      existingOutreach: hydrateIndex(raw.existingOutreach),
      cpp: hydrateIndex(raw.cpp),
      counts: raw.counts || {},
    };
  }

  const [mentionRecords, creatorRecords, outreachRecords, cppValues] = await Promise.all([
    listAllBaseRecords(baseToken, campaign.tables.mentions),
    listAllBaseRecords(baseToken, campaign.tables.creators),
    listAllBaseRecords(baseToken, campaign.tables.outreach),
    readCppSheet({ spreadsheetToken: cppSpreadsheetToken, range: cppRange }),
  ]);
  const mentionKeys = new Set(mentionRecords.map((record) => cellText(recordFieldsObject(record)["去重Key"]).trim()).filter(Boolean));
  const existingCrm = buildRecordIdentityIndex(creatorRecords);
  const existingOutreach = buildRecordIdentityIndex(outreachRecords);
  const cppRoster = buildCppRoster(cppValues);
  const cpp = { handles: cppRoster.handles, emails: cppRoster.emails, names: cppRoster.names, items: [] };
  const raw = {
    generatedAt: new Date().toISOString(),
    source: "feishu",
    baseSource: "provided",
    tables: campaign.tables,
    cppSource: "provided",
    cppRange: "<provided>",
    counts: {
      mentions: mentionRecords.length,
      mentionKeys: mentionKeys.size,
      creators: creatorRecords.length,
      creatorHandles: existingCrm.handles.size,
      outreach: outreachRecords.length,
      outreachHandles: existingOutreach.handles.size,
      cppRows: cppValues.length,
      cppEmails: cppRoster.emails.size,
      cppHandles: cppRoster.handles.size,
      cppNames: cppRoster.names.size,
    },
    existingMentions: { keys: [...mentionKeys] },
    existingCrm: serializeIndex(existingCrm),
    existingOutreach: serializeIndex(existingOutreach),
    cpp: serializeIndex(cpp),
  };
  const writtenPath = await writeJson(path.join(planDir, "dedupe_snapshot.json"), raw);
  return {
    path: writtenPath,
    source: "feishu",
    existingMentions: { keys: mentionKeys },
    existingCrm,
    existingOutreach,
    cpp,
    counts: raw.counts,
  };
}

async function loadItems(paths, datasets, prefix) {
  const items = [];
  const sources = [];
  for (const file of paths) {
    const loaded = await readJson(file);
    items.push(...loaded);
    sources.push({ type: "file", file, count: loaded.length });
  }
  for (const spec of datasets) {
    const [labelMaybe, idMaybe] = spec.includes(":") ? spec.split(":") : ["dataset", spec];
    const datasetId = idMaybe || labelMaybe;
    const loaded = await fetchApifyDataset(datasetId);
    const rawPath = path.join(outDir, `${prefix}_${labelMaybe}_${datasetId}_raw.json`);
    await writeJson(rawPath, loaded);
    items.push(...loaded);
    sources.push({ type: "dataset", label: labelMaybe, datasetId, rawPath, count: loaded.length });
  }
  return { items, sources };
}

function mentionRow(item, logic, datasetTag, extraEvidence = []) {
  const author = getItemAuthor(item);
  if (!itemUrl(item) || !author) return null;
  const ev = evidence(item, extraEvidence, campaign);
  const conf = confidence(item, ev, ev.includes("官方转发/引用"), campaign);
  const normalizedEvidence = ev.map((item) => item === `文本提到 ${campaign.brand}` ? "文本提到目标工具" : item);
  return [
    today,
    "X",
    logic,
    item.searchTerm || datasetTag,
    itemUrl(item),
    feishuDate(item.createdAt || item.created_at),
    clip(item.fullText || item.full_text || item.text || ""),
    item.author?.userName || item.author?.screen_name || item.author?.username || author,
    item.author?.url || `https://x.com/${author}`,
    getFollowers(item),
    getViews(item),
    Number(item.likeCount ?? item.favorite_count ?? 0),
    Number(item.replyCount ?? item.reply_count ?? 0),
    Number(item.retweetCount ?? item.retweet_count ?? 0),
    Number(item.quoteCount ?? item.quote_count ?? 0),
    normalizedEvidence,
    vertical(item, campaign),
    commercialSignals(item),
    officialHandles.has(author) ? "No" : (conf >= 40 ? "Yes" : "Review"),
    `x:${item.id || itemUrl(item)}`,
    datasetTag,
  ];
}

function candidateFromItem(item, source, officialBacked = false, officialAccount = "") {
  const handle = getItemAuthor(item);
  if (!handle || officialHandles.has(handle)) return null;
  const ev = evidence(item, officialBacked ? ["官方转发/引用"] : [], campaign);
  const conf = confidence(item, ev, officialBacked, campaign);
  const candidate = {
    key: `x:${handle}`,
    handle: item.author?.userName || item.author?.screen_name || item.author?.username || handle,
    name: item.author?.name || handle,
    profile: item.author?.url || `https://x.com/${handle}`,
    evidenceUrl: itemUrl(item),
    confidence: conf,
    followers: getFollowers(item),
    avgViews: getViews(item),
    engagement: engagement(item),
    engagementRate: getViews(item) ? Number((engagement(item) / getViews(item)).toFixed(4)) : 0,
    vertical: vertical(item, campaign),
    commercial: commercialSignals(item),
    contact: contactChannels(item.author || {}),
    quality: hasMedia(item) ? 65 : 45,
    brandSafety: item.possiblySensitive ? 40 : 80,
    conversion: ev.includes("竞品对比") ? 70 : 55,
    status: conf >= 50 ? "Yes" : "Likely",
    officialBacked,
    officialAccount,
    source,
    text: item.fullText || item.full_text || item.text || "",
  };
  candidate.total = totalScore(candidate);
  candidate.priority = priority(candidate.total);
  return candidate;
}

function mergeCandidate(existing, candidate) {
  if (!existing) return candidate;
  const merged = { ...existing };
  merged.officialBacked = existing.officialBacked || candidate.officialBacked;
  merged.officialAccount = [...new Set([existing.officialAccount, candidate.officialAccount].filter(Boolean).join(",").split(",").filter(Boolean))].join(",");
  merged.confidence = Math.max(existing.confidence, candidate.confidence);
  merged.avgViews = Math.max(existing.avgViews, candidate.avgViews);
  merged.followers = Math.max(existing.followers, candidate.followers);
  merged.engagement = Math.max(existing.engagement, candidate.engagement);
  merged.engagementRate = Math.max(existing.engagementRate || 0, candidate.engagementRate || 0);
  merged.quality = Math.max(existing.quality, candidate.quality);
  merged.brandSafety = Math.max(existing.brandSafety, candidate.brandSafety);
  merged.conversion = Math.max(existing.conversion, candidate.conversion);
  merged.commercial = [...new Set([...existing.commercial, ...candidate.commercial])];
  merged.contact = [...new Set([...existing.contact, ...candidate.contact])];
  if (candidate.total > existing.total || candidate.officialBacked) {
    merged.evidenceUrl = candidate.evidenceUrl;
    merged.text = candidate.text;
    merged.vertical = candidate.vertical;
    merged.source = candidate.source;
  }
  merged.total = Math.max(totalScore(merged), existing.total, candidate.total);
  merged.priority = priority(merged.total);
  return merged;
}

function buildPlans(runA, runB, dedupeSnapshot) {
  const mentionMap = new Map();
  const creatorMap = new Map();
  let officialBackedSourceRows = 0;
  let officialToOfficialRows = 0;

  function addMention(item, logic, datasetTag, extraEvidence = []) {
    const row = mentionRow(item, logic, datasetTag, extraEvidence);
    if (!row) return;
    mentionMap.set(row[19], row);
  }

  function addCreator(item, source, officialBacked = false, officialAccount = "") {
    const candidate = candidateFromItem(item, source, officialBacked, officialAccount);
    if (!candidate) return;
    creatorMap.set(candidate.key, mergeCandidate(creatorMap.get(candidate.key), candidate));
  }

  for (const item of runA) {
    addMention(item, "关键词搜索", `Run A ${campaign.brand} keywords`);
    addCreator(item, `Run A ${campaign.brand} keywords`, false);
  }

  for (const item of runB) addMention(item, "官方账号时间线", `Run B ${campaign.brand} official timeline`, ["官方转发/引用"]);

  for (const item of runB) {
    const officialAuthor = getItemAuthor(item);
    const related = [getQuoted(item), getRetweeted(item)].filter(Boolean);
    for (const source of related) {
      const sourceAuthor = getItemAuthor(source);
      if (!sourceAuthor) continue;
      if (officialHandles.has(sourceAuthor)) {
        officialToOfficialRows += 1;
        continue;
      }
      officialBackedSourceRows += 1;
      addCreator(source, `Run B ${campaign.brand} official quote/retweet`, true, officialAuthor);
    }
  }

  const creators = [...creatorMap.values()].sort((a, b) => {
    const rank = { A: 4, B: 3, C: 2, D: 1 };
    return (rank[b.priority] - rank[a.priority]) || (b.total - a.total);
  });
  const dedupe = {
    snapshotPath: dedupeSnapshot?.path || "",
    snapshotSource: dedupeSnapshot?.source || "",
    existingMentionsSkipped: 0,
    existingCreatorsSkipped: 0,
    existingOutreachSkipped: 0,
    cppOutreachMarked: 0,
    cppMatchedCreators: 0,
    skippedExistingCreators: [],
    skippedExistingOutreach: [],
    cppMarkedOutreach: [],
  };
  const newCreators = [];

  for (const creator of creators) {
    const identity = creatorIdentity(creator);
    const crmMatch = findIdentityMatch(identity, dedupeSnapshot.existingCrm);
    const cppMatch = findIdentityMatch(identity, dedupeSnapshot.cpp);
    if (cppMatch) dedupe.cppMatchedCreators += 1;
    if (crmMatch) {
      dedupe.existingCreatorsSkipped += 1;
      if (dedupe.skippedExistingCreators.length < 50) dedupe.skippedExistingCreators.push({ handle: creator.handle, match: crmMatch });
      continue;
    }
    newCreators.push({ ...creator, identity, cppMatch });
  }

  const mentionFields = ["采集日期", "平台", "采集逻辑", "关键词/查询", "内容链接", "发布时间", "标题/正文", "作者账号", "作者主页", "粉丝数", "播放数", "点赞数", "评论数", "转发数", "引用数", "命中证据", "内容垂类", "商业化迹象", "是否进入CRM", "去重Key", "备注"];
  const creatorFields = ["创建日期", "姓名/账号", "主平台", "主页链接", "国家/语言", "内容垂类", "粉丝数", "近10条平均播放", "互动率", "内容质量评分", "品牌安全评分", "商业化迹象", "可联系渠道", "联系信息", "推荐合作方式", "转化可能性", "总分", "优先级", "触达状态", "负责人", "下一步动作", "最近跟进日期", "备注"];
  const outreachFields = ["日期", "优先级", "账号", "平台", "主页", "证据链接", "推荐合作方式", "联系渠道", "联系信息", "话术角度", "触达状态", "负责人", "备注"];
  const scoringFields = ["评分模块", "信号/规则", "建议加分", "说明", "强证据", "动作"];
  const scoringRows = args["write-scoring-rules"] ? [["候选人优先级", `被 ${campaign.brand} 官方账号引用/转发的非官方创作者`, 0, "官方引用/转发只作为发现来源和触达上下文，不直接提高 Creator_CRM 总分或优先级。", "No", `可进入 ${campaign.tables.creators}；是否进入 ${campaign.tables.outreach} 取决于创作者本体评分`]] : [];

  const mentionRows = [...mentionMap.values()].filter((row) => {
    const key = cellText(row[19]).trim();
    if (key && dedupeSnapshot.existingMentions.keys.has(key)) {
      dedupe.existingMentionsSkipped += 1;
      return false;
    }
    return true;
  });

  const creatorRows = newCreators.map((creator) => [
    today,
    creator.handle,
    "X",
    creator.profile,
    "EN",
    creator.vertical,
    creator.followers,
    creator.avgViews,
    creator.engagementRate || (creator.avgViews ? Number((creator.engagement / creator.avgViews).toFixed(4)) : 0),
    creator.quality,
    creator.brandSafety,
    creator.commercial,
    creator.contact,
    "",
    creator.priority === "A" ? campaign.collaboration.defaultA : campaign.collaboration.defaultB,
    creator.conversion,
    creator.total,
    creator.priority,
    creator.priority === "A" || creator.priority === "B" ? "Queued" : "Watch",
    null,
    creator.officialBacked ? `${campaign.brand} 官方账号引用/转发背书；人工复核后触达` : `${campaign.brand} 关键词命中；人工复核主页后决定是否触达`,
    null,
    `${creator.source}; ${creator.officialBacked ? `official_backed_by=${creator.officialAccount}; ` : ""}${clip(creator.text, 220)}`,
  ]);

  const outreachRows = [];
  for (const creator of newCreators.filter((item) => item.priority === "A" || item.priority === "B")) {
    const outreachMatch = findIdentityMatch(creator.identity, dedupeSnapshot.existingOutreach);
    if (outreachMatch) {
      dedupe.existingOutreachSkipped += 1;
      if (dedupe.skippedExistingOutreach.length < 50) dedupe.skippedExistingOutreach.push({ handle: creator.handle, match: outreachMatch });
      continue;
    }
    const row = [
      today,
      creator.priority,
      creator.handle,
      "X",
      creator.profile,
      creator.evidenceUrl,
      creator.priority === "A" ? campaign.collaboration.defaultA : campaign.collaboration.defaultB,
      creator.contact.includes("X DM") ? "X DM" : (creator.contact.includes("Email") ? "Email" : (creator.contact.includes("Website") ? "Website" : "Unknown")),
      "",
      (creator.officialBacked ? campaign.collaboration.officialBackedAngle : campaign.collaboration.keywordAngle).replaceAll("{brand}", campaign.brand),
      "Not started",
      null,
      `Score ${creator.total}; ${creator.source}; ${clip(creator.text, 180)}`,
    ];
    if (creator.cppMatch) {
      row[1] = "X";
      row[10] = "Already CPP";
      row[12] = `${row[12]}\nCPP list matched by ${creator.cppMatch.reason}: ${creator.cppMatch.value}; ${today.slice(0, 10)}`;
      dedupe.cppOutreachMarked += 1;
      if (dedupe.cppMarkedOutreach.length < 50) dedupe.cppMarkedOutreach.push({ handle: creator.handle, match: creator.cppMatch });
    }
    outreachRows.push(row);
  }

  return {
    tables: {
      [campaign.tables.mentions]: { fields: mentionFields, rows: mentionRows },
      [campaign.tables.creators]: { fields: creatorFields, rows: creatorRows },
      [campaign.tables.outreach]: { fields: outreachFields, rows: outreachRows },
      [campaign.tables.scoringRules]: {
        fields: scoringFields,
        rows: scoringRows,
      },
    },
    creators,
    newCreators,
    dedupe,
    officialBackedSourceRows,
    officialToOfficialRows,
  };
}

if (!runAPaths.length && !runADatasets.length && !runBPaths.length && !runBDatasets.length) {
  throw new Error("Provide --run-a/--run-b local JSON files or --run-a-dataset/--run-b-dataset dataset ids.");
}

const [runAInput, runBInput, dedupeSnapshot] = await Promise.all([
  loadItems(runAPaths, runADatasets, "apify_x_run_a"),
  loadItems(runBPaths, runBDatasets, "apify_x_run_b"),
  buildDedupeSnapshot(),
]);
const plan = buildPlans(runAInput.items, runBInput.items, dedupeSnapshot);

await Promise.all(Object.entries(plan.tables).map(([table, tablePlan]) => writeJson(path.join(planDir, `${table}.json`), tablePlan)));

const applied = {};
if (apply) {
  for (const [table, tablePlan] of Object.entries(plan.tables)) {
    applied[table] = await larkBatchCreate({ baseToken, table, fields: tablePlan.fields, rows: tablePlan.rows, tag: "run_a_b", tmpDir });
  }
}

const discoveredPriorityCounts = plan.creators.reduce((acc, creator) => {
  acc[creator.priority] = (acc[creator.priority] || 0) + 1;
  return acc;
}, {});
const priorityCounts = plan.newCreators.reduce((acc, creator) => {
  acc[creator.priority] = (acc[creator.priority] || 0) + 1;
  return acc;
}, {});

const manifest = {
  generatedAt: new Date().toISOString(),
  mode: apply ? "apply" : "dry-run",
  campaign: { id: campaign.id, brand: campaign.brand, platform: campaign.platform },
  stage: "discovery_import",
  wroteToFeishu: apply,
  inputs: {
    runAItems: runAInput.items.length,
    runBItems: runBInput.items.length,
    runASources: runAInput.sources.map((source) => ({ type: source.type, label: source.label, datasetId: source.datasetId, count: source.count, file: source.file || source.rawPath })),
    runBSources: runBInput.sources.map((source) => ({ type: source.type, label: source.label, datasetId: source.datasetId, count: source.count, file: source.file || source.rawPath })),
  },
  counts: {
    discoveredCreators: plan.creators.length,
    newCreators: plan.newCreators.length,
    plannedMentions: plan.tables[campaign.tables.mentions].rows.length,
    plannedCreators: plan.tables[campaign.tables.creators].rows.length,
    plannedOutreach: plan.tables[campaign.tables.outreach].rows.length,
    plannedScoringRules: plan.tables[campaign.tables.scoringRules].rows.length,
    existingMentionsSkipped: plan.dedupe.existingMentionsSkipped,
    existingCreatorsSkipped: plan.dedupe.existingCreatorsSkipped,
    existingOutreachSkipped: plan.dedupe.existingOutreachSkipped,
    cppMatchedCreators: plan.dedupe.cppMatchedCreators,
    cppOutreachMarked: plan.dedupe.cppOutreachMarked,
    officialBackedSourceRows: plan.officialBackedSourceRows,
    officialToOfficialRows: plan.officialToOfficialRows,
  },
  priorityCounts,
  discoveredPriorityCounts,
  topCreators: plan.newCreators.slice(0, 12).map((creator) => ({
    handle: creator.handle,
    priority: creator.priority,
    total: creator.total,
    followers: creator.followers,
    avgViews: creator.avgViews,
    evidenceUrl: creator.evidenceUrl,
  })),
  dedupeSnapshot: plan.dedupe.snapshotPath,
  planDir,
};

const summary = {
  generatedAt: new Date().toISOString(),
  mode: apply ? "apply" : "dry-run",
  campaign,
  runLog: {
    campaignId: campaign.id,
    brand: campaign.brand,
    platform: campaign.platform,
    stage: "discovery_import",
    wroteToFeishu: apply,
  },
  baseSource: "provided",
  outDir,
  planDir,
  inputs: { runA: runAInput.sources, runB: runBInput.sources },
  runAItems: runAInput.items.length,
  runBItems: runBInput.items.length,
  plannedMentions: plan.tables[campaign.tables.mentions].rows.length,
  plannedCreators: plan.tables[campaign.tables.creators].rows.length,
  plannedOutreach: plan.tables[campaign.tables.outreach].rows.length,
  plannedScoringRules: plan.tables[campaign.tables.scoringRules].rows.length,
  officialBackedSourceRows: plan.officialBackedSourceRows,
  officialToOfficialRows: plan.officialToOfficialRows,
  priorityCounts,
  discoveredPriorityCounts,
  dedupe: plan.dedupe,
  officialBackedCreators: plan.creators.filter((creator) => creator.officialBacked).length,
  topOfficialBacked: plan.creators.filter((creator) => creator.officialBacked).slice(0, 20).map((creator) => ({
    handle: creator.handle,
    priority: creator.priority,
    total: creator.total,
    officialAccount: creator.officialAccount,
    evidenceUrl: creator.evidenceUrl,
  })),
  topCreators: plan.creators.slice(0, 30).map((creator) => ({
    handle: creator.handle,
    priority: creator.priority,
    total: creator.total,
    followers: creator.followers,
    avgViews: creator.avgViews,
    evidenceUrl: creator.evidenceUrl,
  })),
  applied,
  manifest,
};

const summaryPath = await writeJson(path.join(outDir, "import_run_a_b_summary.json"), summary);
const manifestPath = await writeJson(path.join(outDir, "run_manifest.json"), manifest);
console.log(JSON.stringify({ summaryPath, manifestPath, manifest }, null, 2));

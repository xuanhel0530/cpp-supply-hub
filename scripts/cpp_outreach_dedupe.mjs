#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const X_URL_RE = /(?:x|twitter)\.com\/([^/?#\s]+)/i;
const X_URL_RE_GLOBAL = /(?:x|twitter)\.com\/([^/?#\s]+)/gi;
const FIELD_ALIASES = {
  name: ["name", "姓名", "名字", "creator", "creator name", "full name", "姓名/账号", "账号"],
  email: ["email", "邮箱", "mail", "e-mail"],
  handle: ["x", "twitter", "twitter handle", "x handle", "handle", "username", "screen name", "账号", "主页", "profile", "profile url", "social", "social media", "social media link", "social link", "link"],
};

const baseToken = process.env.FEISHU_BASE_TOKEN || "";
const outreachTable = process.env.OUTREACH_TABLE || "Outreach_Queue";
const cppSpreadsheetToken = process.env.CPP_SPREADSHEET_TOKEN || "";
const cppRange = process.env.CPP_RANGE || "";
const outDir = process.env.OUT_DIR || path.join(process.cwd(), "outputs");
const apply = process.argv.includes("--apply");

if (!baseToken) throw new Error("Set FEISHU_BASE_TOKEN before reading Outreach_Queue.");
if (!cppSpreadsheetToken || !cppRange) throw new Error("Set CPP_SPREADSHEET_TOKEN and CPP_RANGE before reading the CPP roster.");

function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

function normalizeName(value = "") {
  return String(value).trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, " ");
}

function normalizeXHandle(value = "") {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const urlMatch = raw.match(X_URL_RE);
  const handle = urlMatch ? urlMatch[1] : raw;
  return handle.replace(/^@/, "").replace(/[?#/].*$/, "").trim().toLowerCase();
}

function cellText(value) {
  if (value === null || value === undefined) return "";
  if (["string", "number", "boolean"].includes(typeof value)) return String(value);
  if (Array.isArray(value)) return value.map(cellText).filter(Boolean).join(" ");
  if (typeof value === "object") return [value.text, value.link, value.name, value.value].map(cellText).filter(Boolean).join(" ");
  return "";
}

function headerKind(header = "") {
  const normalized = normalizeName(header);
  for (const [kind, aliases] of Object.entries(FIELD_ALIASES)) {
    if (aliases.some((alias) => normalized === alias || normalized.includes(alias))) return kind;
  }
  return "";
}

function emailsFromText(value = "") {
  return [...cellText(value).matchAll(EMAIL_RE)].map((match) => normalizeEmail(match[0]));
}

function handlesFromText(value = "") {
  const text = cellText(value);
  const handles = new Set();
  for (const urlMatch of text.matchAll(X_URL_RE_GLOBAL)) handles.add(normalizeXHandle(urlMatch[1]));
  if (/^@?[a-z0-9_]{2,30}$/i.test(text.trim())) handles.add(normalizeXHandle(text));
  return [...handles].filter(Boolean);
}

function getField(fields, names) {
  for (const name of names) {
    const value = fields[name];
    if (Array.isArray(value)) return value.join(" ");
    if (value !== undefined && value !== null) return String(value);
  }
  return "";
}

function appendNote(existing = "", addition) {
  const current = String(existing || "").trim();
  if (!current) return addition;
  if (current.includes(addition)) return current;
  return `${current}\n${addition}`;
}

function buildCppRoster(values = []) {
  const [firstRow = [], ...restRows] = values;
  const firstRowKinds = firstRow.map((cell) => headerKind(cellText(cell)));
  const hasHeader = firstRowKinds.some(Boolean) && !firstRow.some((cell) => emailsFromText(cell).length > 0);
  const headers = hasHeader ? firstRow : [];
  const rows = hasHeader ? restRows : values;
  const kinds = headers.map((header) => headerKind(cellText(header)));
  const records = [];
  const emails = new Set();
  const handles = new Set();
  const names = new Set();

  for (const row of rows) {
    const record = { raw: row, name: "", emails: [], handles: [] };
    row.forEach((cell, index) => {
      const value = cellText(cell).trim();
      if (!value) return;
      const kind = kinds[index];
      if ((kind === "name" || (!hasHeader && index === 0)) && !record.name) record.name = normalizeName(value);
      if (kind === "email") record.emails.push(...emailsFromText(value));
      if (kind === "handle") record.handles.push(...handlesFromText(value));
      record.emails.push(...emailsFromText(value));
      if ((X_URL_RE.test(value) || /^@?[a-z0-9_]{2,30}$/i.test(value)) && kind === "handle") record.handles.push(...handlesFromText(value));
    });
    record.emails = [...new Set(record.emails)];
    record.handles = [...new Set(record.handles)];
    if (!record.name && row[0]) record.name = normalizeName(cellText(row[0]));
    if (!record.name && !record.emails.length && !record.handles.length) continue;
    record.emails.forEach((email) => emails.add(email));
    record.handles.forEach((handle) => handles.add(handle));
    if (record.name) names.add(record.name);
    records.push(record);
  }
  return { records, emails, handles, names };
}

function identityFromOutreach(fields = {}) {
  const name = normalizeName(getField(fields, ["姓名/账号", "姓名", "账号", "Name"]));
  const profile = getField(fields, ["主页链接", "作者主页", "主页", "Profile", "profile", "Profile URL"]);
  const contact = getField(fields, ["联系信息", "Contact", "email", "Email"]);
  const evidence = getField(fields, ["证据链接", "内容链接"]);
  const combined = [name, profile, contact, evidence].join(" ");
  const emails = [...new Set(emailsFromText(combined))];
  const handles = [...new Set([normalizeXHandle(name), ...handlesFromText(profile), ...handlesFromText(evidence)].filter(Boolean))];
  return { name, emails, handles };
}

function classifyOutreachRecord(record, roster) {
  const fields = record.fields || {};
  const priority = String(fields["优先级"] || "").trim().toUpperCase();
  const identity = identityFromOutreach(fields);
  if (priority === "X") return { id: record.id, action: "skip", reason: "already_x", identity };
  for (const email of identity.emails) if (roster.emails.has(email)) return { id: record.id, action: "update", reason: "email", value: email, identity };
  for (const handle of identity.handles) if (roster.handles.has(handle)) return { id: record.id, action: "update", reason: "handle", value: handle, identity };
  if (identity.name && roster.names.has(identity.name)) return { id: record.id, action: "review", reason: "name", value: identity.name, identity };
  return { id: record.id, action: "none", reason: "", identity };
}

function patchForCppMatch(fields = {}, match, now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  const note = `CPP list matched by ${match.reason}: ${match.value}; ${date}`;
  return {
    "优先级": "X",
    "触达状态": "Already CPP",
    "备注": appendNote(fields["备注"], note),
  };
}

function planOutreachCppUpdates(records = [], roster, now = new Date()) {
  const updates = [];
  const review = [];
  const skipped = [];
  for (const record of records) {
    const match = classifyOutreachRecord(record, roster);
    if (match.action === "update") updates.push({ id: record.id, match, patch: patchForCppMatch(record.fields || {}, match, now) });
    else if (match.action === "review") review.push({ id: record.id, match });
    else if (match.action === "skip") skipped.push({ id: record.id, match });
  }
  return { updates, review, skipped };
}

async function runLark(args) {
  const { stdout, stderr } = await execFileAsync("lark-cli", args, { maxBuffer: 1024 * 1024 * 20 });
  if (stderr) process.stderr.write(stderr);
  const parsed = JSON.parse(stdout);
  if (parsed.ok === false || parsed.code > 0) throw new Error(stdout);
  return parsed;
}

async function readCppSheet() {
  const result = await runLark(["sheets", "+read", "--spreadsheet-token", cppSpreadsheetToken, "--range", cppRange, "--as", "bot"]);
  return result.data?.values || result.data?.valueRange?.values || result.values || [];
}

async function listAllRecords(table) {
  const all = [];
  for (let offset = 0; ; offset += 200) {
    const result = await runLark(["base", "+record-list", "--base-token", baseToken, "--table-id", table, "--limit", "200", "--offset", String(offset), "--format", "json", "--as", "bot"]);
    const data = result.data || {};
    const fields = data.fields || [];
    const rows = data.data || [];
    const ids = data.record_id_list || [];
    rows.forEach((row, index) => all.push({ id: ids[index], fields: Object.fromEntries(fields.map((field, fieldIndex) => [field, row[fieldIndex]])) }));
    if (!data.has_more || rows.length === 0) break;
  }
  return all;
}

async function applyUpdates(updates) {
  let count = 0;
  for (const update of updates) {
    await runLark(["base", "+record-upsert", "--base-token", baseToken, "--table-id", outreachTable, "--record-id", update.id, "--json", JSON.stringify(update.patch), "--as", "bot"]);
    count += 1;
  }
  return count;
}

const [cppValues, outreachRecords] = await Promise.all([readCppSheet(), listAllRecords(outreachTable)]);
const roster = buildCppRoster(cppValues);
const plan = planOutreachCppUpdates(outreachRecords, roster);
const applied = apply ? await applyUpdates(plan.updates) : 0;
await fs.mkdir(outDir, { recursive: true });
const summary = {
  generatedAt: new Date().toISOString(),
  mode: apply ? "apply" : "dry-run",
  cppSource: "provided",
  cppRange: "<provided>",
  baseSource: "provided",
  outreachTable,
  cppRows: cppValues.length,
  cppRecords: roster.records.length,
  cppEmails: roster.emails.size,
  cppHandles: roster.handles.size,
  cppNames: roster.names.size,
  outreachRecords: outreachRecords.length,
  plannedUpdates: plan.updates.length,
  reviewNeeded: plan.review.length,
  alreadyX: plan.skipped.length,
  applied,
  updates: plan.updates.map((item) => ({ recordId: item.id, reason: item.match.reason, value: item.match.value, patch: item.patch })),
  review: plan.review.map((item) => ({ recordId: item.id, reason: item.match.reason, value: item.match.value, identity: item.match.identity })),
};
const outputPath = path.join(outDir, "cpp_outreach_dedupe_summary.json");
await fs.writeFile(outputPath, JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ outputPath, ...summary }, null, 2));

/* BindReady logic: reading Excel rows and building the emails.
   Nothing here touches the page, so it can be tested on its own with `npm test`. */
(function (root) {
"use strict";

/* ---------- defaults ---------- */
const DEFAULT_CODES = {
  "REG":   {name: "Vehicle Registration", note: ""},
  "DDC":   {name: "Defensive Driving Course (DDC)", note: ""},
  "DMV":   {name: "DMV Abstract (Driving Record)", note: ""},
  "TITLE": {name: "Vehicle Title", note: ""},
  "DL":    {name: "Driver's License", note: "Front and back, not expired"},
  "TLC":   {name: "TLC License", note: ""}
};

const OLD_DEFAULT_SUBJECT = "Require Documents For {policy}";
const DEFAULT_BODY = [
  "Dear {name},", "",
  "Please provide the following documents:", "",
  "{documents}", "",
  "Please reply to this email with clear photos or scans of the documents above.", "",
  "If you have any questions, just reply to this email or give us a call.", "",
  "Best Regards,", "{signature}"
].join("\n");

const DEFAULT_TEMPLATES = [
  {id: "new", name: "New policy", lang: "en", subject: "Required Documents for {policy}", body: DEFAULT_BODY},
  {id: "reminder", name: "Reminder", lang: "en", subject: "Reminder: Documents Still Needed for {policy}", body: [
    "Dear {name},", "",
    "This is a friendly reminder that we are still waiting for the following documents:", "",
    "{documents}", "",
    "Please send them by {deadline} so we can complete your policy without delay. You can reply to this email with clear photos or scans.", "",
    "If you have already sent them, please ignore this message.", "",
    "Best Regards,", "{signature}"].join("\n")},
  {id: "renewal", name: "Renewal", lang: "en", subject: "Documents Needed to Renew {policy}", body: [
    "Dear {name},", "",
    "Your policy {policy} is coming up for renewal. To renew it, please provide the following documents:", "",
    "{documents}", "",
    "Please reply to this email with clear photos or scans by {deadline}.", "",
    "If you have any questions, just reply to this email or give us a call.", "",
    "Best Regards,", "{signature}"].join("\n")},
  {id: "endorsement", name: "Endorsement", lang: "en", subject: "Documents Needed for Your Policy Change ({policy})", body: [
    "Dear {name},", "",
    "To make the change you asked for on your policy {policy}, we need the following documents:", "",
    "{documents}", "",
    "Please reply to this email with clear photos or scans of the documents above.", "",
    "If you have any questions, just reply to this email or give us a call.", "",
    "Best Regards,", "{signature}"].join("\n")},
  {id: "bn-new", name: "New policy (Bangla)", lang: "bn", subject: "পলিসি {policy}-এর জন্য প্রয়োজনীয় কাগজপত্র", body: [
    "প্রিয় {name},", "",
    "আপনার পলিসি চালু করার জন্য অনুগ্রহ করে নিচের কাগজপত্রগুলো পাঠান:", "",
    "{documents}", "",
    "এই ইমেইলের উত্তরে কাগজপত্রগুলোর পরিষ্কার ছবি বা স্ক্যান পাঠাবেন। সম্ভব হলে {deadline}-এর মধ্যে পাঠান।", "",
    "কোনো প্রশ্ন থাকলে এই ইমেইলের উত্তর দিন অথবা আমাদের ফোন করুন।", "",
    "ধন্যবাদান্তে,", "{signature}"].join("\n")}
];

const PLACEHOLDERS = ["name", "policy", "documents", "signature", "date", "deadline", "type"];

const TYPO_DOMAINS = {"gmai.com":"gmail.com","gmial.com":"gmail.com","gmal.com":"gmail.com","gamil.com":"gmail.com","gmail.co":"gmail.com","gnail.com":"gmail.com","gmail.con":"gmail.com","yaho.com":"yahoo.com","yahooo.com":"yahoo.com","hotmal.com":"hotmail.com","hotmial.com":"hotmail.com","outlok.com":"outlook.com","iclod.com":"icloud.com"};
const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;
const STATUS_WORDS = new Set(["pending","done","sent","active","new","renewal","yes","no","n/a","na","bound","cancelled","canceled","quoted","complete","completed","open","closed","waiting","received","ok","follow up","urgent","paid","unpaid","hold","on hold"]);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ---------- small helpers ---------- */
function titleCase(s){
  return String(s||"").trim().toLowerCase().replace(/\s+/g," ")
    .replace(/(^|[\s\-'(])([a-z])/g, (m,a,b) => a + b.toUpperCase())
    .replace(/\bMc([a-z])/g, (m,a) => "Mc" + a.toUpperCase());
}
function escHtml(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

// Codes can be stored the old way ("REG": "Vehicle Registration") or the new way ("REG": {name, note}).
function normalizeCodes(obj){
  const out = {};
  if (!obj || typeof obj !== "object") return out;
  for (const k of Object.keys(obj)){
    const code = String(k).trim().toUpperCase();
    const v = obj[k];
    if (!code) continue;
    if (typeof v === "string"){ if (v.trim()) out[code] = {name: v.trim(), note: ""}; }
    else if (v && typeof v.name === "string" && v.name.trim()) out[code] = {name: v.name.trim(), note: String(v.note||"").trim()};
  }
  return out;
}

// Split on , ; / and new lines, but not inside brackets: "DL (OWNER/DRIVER)" stays one item.
function splitTopLevel(raw){
  const s = String(raw||""), out = [];
  let depth = 0, cur = "";
  for (const ch of s){
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if (depth === 0 && /[,;\/\n]/.test(ch)){ out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

/* ---------- documents ---------- */
function expandDocs(raw, codesIn){
  const codes = normalizeCodes(codesIn);
  const out = [], seen = new Set();
  for (const item of splitTopLevel(raw)){
    const m = item.match(/^(.+?)\s*(?:\(([^)]*)\))?\s*$/);
    const written = m ? m[1].trim() : item;
    const code = written.toUpperCase();
    const who = m && m[2] ? titleCase(m[2].replace(/\s*\/\s*/g, " / ")) : "";
    const known = has(codes, code);
    const base = known ? codes[code].name : written;
    const note = known ? codes[code].note : "";
    const label = base + (who ? " – " + who : "");
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({code, who, base, note, label, key, known, item});
  }
  return out;
}

// One line per person: "TLC License, Vehicle Registration for Fokrul Islam" / "TLC License for your driver".
// (OWNER) means the client. Each document's note is shown once, under the first line that has it.
function groupDocLines(docs, clientName){
  const groups = new Map();
  for (const d of docs){
    const key = d.who.toLowerCase();
    if (!groups.has(key)) groups.set(key, {who: d.who, items: [], notes: []});
    const g = groups.get(key);
    if (!g.items.some(x => x.toLowerCase() === d.base.toLowerCase())) g.items.push(d.base);
    if (d.note) g.notes.push({base: d.base, note: d.note});
  }
  const keys = [...groups.keys()].sort((a, b) => (b === "owner") - (a === "owner"));   // owner first
  const noted = new Set();
  return keys.map(k => {
    const g = groups.get(k);
    let who = "";
    if (k === "owner") who = " for " + (clientName || "you");
    else if (/driver/.test(k)) who = " for your " + k;
    else if (k) who = " for " + g.who;
    const notes = g.notes.filter(n => { const nk = n.base.toLowerCase(); if (noted.has(nk)) return false; noted.add(nk); return true; });
    return {text: g.items.join(", ") + who, notes};
  });
}

/* ---------- templates ---------- */
function fillTemplate(t, vals){
  return String(t == null ? "" : t).replace(/\{\s*(\w+)\s*\}/g, (m, k) => {
    k = k.toLowerCase();
    return has(vals, k) ? vals[k] : m;
  });
}
function leftoverPlaceholders(s){
  const out = [];
  String(s||"").replace(/\{\s*(\w+)\s*\}/g, (m) => { if (!out.includes(m)) out.push(m); return m; });
  return out;
}
function hasDocumentsSlot(body){ return /\{\s*documents\s*\}/i.test(String(body||"")); }

function parseISODate(s){
  const m = String(s||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2]-1, +m[3]) : null;
}
function toISODate(d){ return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); }
function addDays(d, n){ const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
function formatDate(d, lang){
  if (!d) return "";
  const opts = {weekday: "long", day: "numeric", month: "long", year: "numeric"};
  try { return d.toLocaleDateString(lang === "bn" ? "bn-BD" : "en-US", opts); }
  catch(e){ return d.toDateString(); }
}

// f: {name, ref, type, docs, sig, received[], subjectTpl, bodyTpl, deadline "YYYY-MM-DD", today Date, lang}
function buildEmail(f, codes){
  const docs = expandDocs(f.docs, codes);
  const received = new Set((f.received || []).map(x => String(x).toLowerCase()));
  const pending = docs.filter(d => !received.has(d.key));
  const policy = String(f.ref||"").trim();
  const name = titleCase(f.name);
  let lines;
  if (!docs.length) lines = [{text: "(add the required documents)", notes: []}];
  else if (!pending.length) lines = [{text: "(all documents received)", notes: []}];
  else lines = groupDocLines(pending, name);

  const lang = f.lang || "en";
  const TOKEN = "\u0000DOCS\u0000";
  const vals = {
    name: name || (lang === "bn" ? "গ্রাহক" : "Customer"),
    policy, ref: policy,
    documents: TOKEN,
    signature: String(f.sig||"").trim(),
    type: String(f.type||"").trim(),
    date: formatDate(f.today || new Date(), lang)
  };
  const dl = parseISODate(f.deadline);
  if (dl) vals.deadline = formatDate(dl, lang);

  const subjectTpl = f.subjectTpl == null ? DEFAULT_TEMPLATES[0].subject : f.subjectTpl;
  const bodyTpl = f.bodyTpl == null ? DEFAULT_TEMPLATES[0].body : f.bodyTpl;

  let subject = fillTemplate(subjectTpl, Object.assign({}, vals, {documents: lines.map(l => l.text).join(", ")}))
    .replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim();
  if (!policy) subject = subject.replace(/\s+(for|to renew|-|–|:|#)$/i, "").trim();   // no dangling "for" when the policy number is empty

  const filled = fillTemplate(bodyTpl, vals)
    .split("\n").map(l => l.replace(/[ \t]{2,}/g, " ").replace(/ ([,.:;])/g, "$1")).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim();
  const leftovers = leftoverPlaceholders(subject + "\n" + filled);

  const parts = filled.split(TOKEN);
  const plainDocs = lines.map(l => [l.text].concat(l.notes.map(n => "   - " + n.base + ": " + n.note)).join("\n")).join("\n");
  const htmlDocs = lines.map(l => "<b>" + escHtml(l.text) + "</b>" +
    l.notes.map(n => '<br><span style="color:#555">&nbsp;&nbsp;&nbsp;– ' + escHtml(n.base + ": " + n.note) + "</span>").join("")).join("<br>");
  const body = parts.join(plainDocs);
  const bodyHtml = parts.map(p => escHtml(p).replace(/\n/g, "<br>")).join(htmlDocs);
  return {subject, body, bodyHtml, lines, docs, pending, leftovers, hasDocsSlot: hasDocumentsSlot(bodyTpl)};
}

/* ---------- emails ---------- */
function splitEmails(raw){ return String(raw||"").split(/[;,\s]+/).map(s => s.replace(/^<|>$/g,"").trim().toLowerCase()).filter(Boolean); }
function cleanEmails(raw){ return splitEmails(raw).filter(x => x.includes("@")).join(", "); }
function emailProblems(raw){
  const probs = [];
  for (const a of splitEmails(raw)){
    if (!EMAIL_RE.test(a)) { probs.push(a + " is not a valid email address."); continue; }
    const d = a.split("@")[1];
    if (TYPO_DOMAINS[d]) probs.push(a + " looks like a typo. Did you mean @" + TYPO_DOMAINS[d] + "?");
  }
  return probs;
}

/* ---------- reading what was copied from Excel ---------- */
// All rows of tab-separated text (handles quoted multi-line cells). Empty rows are dropped.
function parseExcelRows(text){
  const s = String(text||"").replace(/\r\n?/g, "\n");
  const rows = []; let row = [], cur = "", atStart = true, i = 0;
  while (i < s.length){
    const ch = s[i];
    if (atStart && ch === '"'){
      i++;
      while (i < s.length){
        if (s[i] === '"' && s[i+1] === '"'){ cur += '"'; i += 2; }
        else if (s[i] === '"'){ i++; break; }
        else cur += s[i++];
      }
      atStart = false; continue;
    }
    if (ch === "\t"){ row.push(cur.trim()); cur = ""; atStart = true; i++; continue; }
    if (ch === "\n"){ row.push(cur.trim()); rows.push(row); row = []; cur = ""; atStart = true; i++; continue; }
    cur += ch; atStart = false; i++;
  }
  if (cur !== "" || row.length){ row.push(cur.trim()); rows.push(row); }
  return rows.filter(r => r.some(c => c));
}
function parseExcelRow(text){ return parseExcelRows(text)[0] || []; }

// Header names → fields. The order matters: "Client Email" is email, "Policy Type" is type.
const HEADER_RULES = [
  ["email", /e-?mail/i],
  ["docs",  /\b(docs?|documents?|required|missing|needed)\b/i],
  ["type",  /\b(type|coverage|line of business|lob|product)\b/i],
  ["ref",   /\b(policy|pol|ref|reference|quote|binder)\b|#/i],
  ["name",  /\b(name|client|insured|customer|owner|applicant)\b/i]
];
function headerField(cell){
  const c = String(cell||"").trim();
  if (!c || c.length > 40 || /@/.test(c) || /\d{4,}/.test(c)) return "";
  for (const [f, re] of HEADER_RULES) if (re.test(c)) return f;
  return "";
}
// Returns the field for each column if this row looks like a header row, otherwise null.
function detectHeader(cells){
  const used = new Set();
  const fields = cells.map(c => { const f = headerField(c); if (!f || used.has(f)) return ""; used.add(f); return f; });
  return used.size >= 2 && (used.has("email") || used.has("name")) ? fields : null;
}
function mapRow(cells, fields){
  const r = {name:"", email:"", type:"", ref:"", docs:""};
  fields.forEach((f, i) => { if (f && !r[f]) r[f] = String(cells[i]||"").trim(); });
  if (r.email) r.email = cleanEmails(r.email) || r.email;
  return r;
}
// A saved column layout fits if the row is about as wide and the email column has an email in it.
function fitsSaved(cells, saved){
  if (!saved || !Array.isArray(saved.fields)) return false;
  const last = saved.fields.reduce((m, f, i) => f ? i : m, -1);
  if (last < 0 || cells.length <= last || cells.length > saved.fields.length + 1) return false;
  const e = saved.fields.indexOf("email");
  return e < 0 || /@/.test(cells[e] || "");
}

// Guess which cell is which when there is no header row.
function classifyRow(cells, codesIn){
  const codes = normalizeCodes(codesIn);
  const r = {name:"", email:"", type:"", ref:"", docs:""};
  const rest = [];
  for (const raw of cells){
    const c = String(raw||"").trim();
    if (!c) continue;
    if (!r.email && /@/.test(c) && !/\s{2,}/.test(c)){
      const em = cleanEmails(c);
      if (em){ r.email = em; continue; }
    }
    const digits = c.replace(/\.0$/, "");
    if (/^\d+$/.test(digits)){
      if (digits.length <= 4) continue;                                   // row number
      if (digits.length === 10 || digits.length === 11) continue;         // phone
      if (!r.ref){ r.ref = digits; continue; }                            // policy number made of digits only
      continue;
    }
    if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/.test(c)) continue;         // date
    if (/\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]\d{4}/.test(c) && !/[a-z]{3,}/i.test(c.replace(/ext/i,""))) continue; // phone
    if (!r.ref && /^[A-Z]{2,6}[-\s]?\d{4,}[A-Z0-9-]*(\s*\(.*\))?$/i.test(c)){ r.ref = c; continue; }
    rest.push(c);
  }
  // Documents: the cell with the most known codes, where most of its items are codes. Ties go to the later column.
  let best = -1, bestScore = 0;
  rest.forEach((c, i) => {
    const items = expandDocs(c, codes);
    const known = items.filter(d => d.known).length;
    if (known && known * 2 >= items.length && known >= bestScore){ best = i; bestScore = known; }
  });
  if (best >= 0) r.docs = rest.splice(best, 1)[0];
  const isStatus = c => STATUS_WORDS.has(c.toLowerCase());
  const looksLikeName = c => /^[A-Za-z][A-Za-z.'\- ]*$/.test(c) && !isStatus(c);
  const ni = rest.findIndex(looksLikeName);
  if (ni >= 0) r.name = rest.splice(ni, 1)[0];
  else if (rest.length) r.name = rest.shift();
  r.type = rest.find(c => !isStatus(c)) || "";
  return r;
}

// Everything that was pasted → a list of clients.
function readPaste(text, codes, saved){
  const rows = parseExcelRows(text);
  const res = {clients: [], header: null, mapped: false, rows: rows.length};
  if (!rows.length) return res;
  let fields = detectHeader(rows[0]), start = 0;
  if (fields){ start = 1; res.header = {headers: rows[0].slice(), fields}; }
  else if (fitsSaved(rows[0], saved)) fields = saved.fields;
  res.mapped = !!fields;
  for (const cells of rows.slice(start)){
    const r = fields ? mapRow(cells, fields) : classifyRow(cells, codes);
    if (r.name || r.email || r.docs) res.clients.push(r);
  }
  return res;
}

/* ---------- log of emails opened ---------- */
function logToTsv(entries){
  const cell = v => { const s = String(v == null ? "" : v); return /[\t\n"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = ["Date", "Time", "Client", "Email", "Policy", "Template", "Documents requested"];
  return [head].concat(entries.map(e => [e.day, e.time, e.name, e.email, e.ref, e.template, (e.docs||[]).join(", ")]))
    .map(r => r.map(cell).join("\t")).join("\n");
}
function alreadyEmailed(log, email, templateId, day){
  const want = splitEmails(email).filter(x => x.includes("@")).sort().join(",");
  if (!want) return null;
  return (log||[]).find(e => e.day === day && e.templateId === templateId && splitEmails(e.email).sort().join(",") === want) || null;
}

/* ---------- settings file ---------- */
function cleanTemplates(list){
  if (!Array.isArray(list)) return null;
  const seen = new Set(), out = [];
  for (const t of list){
    if (!t || typeof t.subject !== "string" || typeof t.body !== "string") continue;
    let id = String(t.id || "").replace(/[^\w-]/g, "") || ("t" + out.length);
    while (seen.has(id)) id += "x";
    seen.add(id);
    out.push({id, name: String(t.name || "Template").slice(0, 60), lang: t.lang === "bn" ? "bn" : "en", subject: t.subject, body: t.body});
  }
  return out.length ? out : null;
}
// Checks a settings file someone shared. Signatures are personal, so they are never in it.
function validateSettings(obj){
  if (!obj || typeof obj !== "object" || obj.app !== "BindReady") throw new Error("This isn't a BindReady settings file.");
  const out = {};
  if (obj.codes){ const c = normalizeCodes(obj.codes); if (Object.keys(c).length) out.codes = c; }
  const t = cleanTemplates(obj.templates); if (t) out.templates = t;
  if (typeof obj.cc === "string") out.cc = obj.cc.trim();
  if (Number.isFinite(obj.deadlineDays) && obj.deadlineDays >= 0 && obj.deadlineDays <= 60) out.deadlineDays = Math.round(obj.deadlineDays);
  if (!Object.keys(out).length) throw new Error("The file has no settings in it.");
  return out;
}

const api = {DEFAULT_CODES, DEFAULT_BODY, DEFAULT_TEMPLATES, OLD_DEFAULT_SUBJECT, PLACEHOLDERS, TYPO_DOMAINS, EMAIL_RE,
  titleCase, escHtml, normalizeCodes, splitTopLevel, expandDocs, groupDocLines, fillTemplate, leftoverPlaceholders,
  hasDocumentsSlot, parseISODate, toISODate, addDays, formatDate, buildEmail, splitEmails, cleanEmails, emailProblems,
  parseExcelRows, parseExcelRow, headerField, detectHeader, mapRow, fitsSaved, classifyRow, readPaste,
  logToTsv, alreadyEmailed, cleanTemplates, validateSettings};
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.BR = api;
})(this);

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
// A cell with any of these words is a note or a role, not a client's name.
const NOT_NAME_WORDS = new Set(("owner driver drivers voicemail voice mail forward forwarded email emailed e-mail call called calling callback text texted sms whatsapp phone " +
  "left message msg vm no answer busy sent send reminder waiting pending done need needs needed renewal renew cancel cancelled canceled active new " +
  "follow up policy insurance auto tlc to the in on by of for at with please asap today tomorrow yes not n/a client spoke will wants waiting").split(" "));
// Words that mean a cell is a document, even when it isn't one of the codes: "DMV ABSTRACT", "INS CARD".
const DOC_WORDS = /\b(licen[cs]e|registration|reg|title|abstract|card|ins|insurance|certificate|cert|proof|copy|copies|inspection|photos?|pics?|id|passport|lease|utility bill|bank statement|statement|course|letter|form|report|record|mvr|declaration|dec page|ssn|ein|w-?9|receipt|invoice|tlc|ddc|dmv|dl|plate|vin|odometer|void check|cheque|diploma|medical|fingerprint|hack|medallion|base letter|lic)\b/i;
const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december";
// In "REG (In JAN)" the brackets hold a note, not a person.
const PERSON_WORDS = /^(owner|owners|driver|drivers|co[- ]?owner|insured|applicant|spouse|wife|husband|son|daughter|father|mother|partner|both|all|client|customer|you)$/i;
const NOTE_RE = new RegExp("\\d|\\b(" + MONTHS + "|in|by|due|before|after|until|till|expired|expiring|expiry|renew|renewal|copy|copies|front|back|side|sides|new|old|updated|current|latest|valid|pdf|photo|scan|clear|colou?r|only|also|missing|needed|pending|asap|today|tomorrow|week|month|year)\\b", "i");
function isPerson(p){
  const t = String(p).trim();
  if (!t) return false;
  if (PERSON_WORDS.test(t)) return true;
  if (NOTE_RE.test(t)) return false;
  return /^[A-Za-z][A-Za-z.'\-]*( [A-Za-z][A-Za-z.'\-]*){0,3}$/.test(t);
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ---------- small helpers ---------- */
function titleCase(s){
  return String(s||"").trim().toLowerCase().replace(/\s+/g," ")
    .replace(/(^|[\s\-'(])([a-z])/g, (m,a,b) => a + b.toUpperCase())
    .replace(/\bMc([a-z])/g, (m,a) => "Mc" + a.toUpperCase());
}
function escHtml(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

// "SHARMA, KIRAN" → "Kiran Sharma"; other names just get capitals fixed.
function clientName(s){
  const m = String(s||"").trim().match(/^([^,]+),\s*([^,]+)$/);
  return titleCase(m ? m[2] + " " + m[1] : s);
}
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
    const known = has(codes, code);
    const base = known ? codes[code].name : written;
    const note = known ? codes[code].note : "";
    // "DL (OWNER/DRIVER)" or "DL (John, Mary)" means one licence for each person.
    const inside = m && m[2] ? m[2].trim() : "";
    let people = inside ? inside.split(/\s*(?:\/|,|&|\band\b)\s*/i).map(x => x.trim()).filter(Boolean) : [];
    let extra = "";
    if (people.length && !people.every(isPerson)){ extra = inside; people = []; }   // "(In JAN)", "(front and back)"
    const shown = base + (extra ? " (" + extra + ")" : "");
    for (const p of (people.length ? people : [""])){
      const who = p ? titleCase(p) : "";
      const label = shown + (who ? " – " + who : "");
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({code, who, base, shown, extra, note, label, key, known, item, written});
    }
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
    const shown = d.shown || d.base;
    if (!g.items.some(x => x.toLowerCase() === shown.toLowerCase())) g.items.push(shown);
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
  const name = clientName(f.name);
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
  const body = parts.join(plainDocs);
  const bodyHtml = gmailHtml(filled, TOKEN, lines);
  return {subject, body, bodyHtml, lines, docs, pending, leftovers, hasDocsSlot: hasDocumentsSlot(bodyTpl)};
}

// The email as Gmail writes it itself: one <div> per line, <div><br></div> for an empty line, <b> for bold,
// and Gmail's own indent for the tips. No fonts or sizes, so pasted text looks like text typed in Gmail.
const TIP_INDENT = '<blockquote style="margin:0px 0px 0px 40px;border:none;padding:0px">';
const TIP_COLOR = "#5f6368";
const TIP_HIGHLIGHT = "background-color:rgb(255,255,0);color:rgb(32,33,36)";   // what Gmail's own yellow highlight writes
function gmailHtml(filled, token, lines){
  const line = t => t.trim() === "" ? "<div><br></div>" : "<div>" + escHtml(t) + "</div>";
  const docs = lines.map(l => "<div><b>" + escHtml(l.text) + "</b></div>" +
    (l.notes.length ? TIP_INDENT + l.notes.map(n => '<div><span style="color:' + TIP_COLOR + '">– ' + escHtml(n.base) + ': </span><span style="' + TIP_HIGHLIGHT + '">' + escHtml(n.note) + "</span></div>").join("") + "</blockquote>" : "")).join("");
  const out = String(filled).split("\n").map(t => {
    if (t.trim() === token) return docs;
    if (t.includes(token)) return t.split(token).map(x => x.trim() ? line(x) : "").join(docs);
    return line(t);
  }).join("");
  return '<div dir="ltr">' + out + "</div>";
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

/* ---------- which column is which ----------
   Every column is scored for every field by what's in it (an email has @, documents are known codes,
   a policy number has letters then digits...). Header names, if any, only add hints. Each field then
   goes to its best column, so the order of the columns doesn't matter. A correction the person makes
   is remembered by header name (or by row width when there's no header) and always wins. */
const FIELDS = ["email", "docs", "ref", "name", "type"];           // also the order used to break ties
const FIELD_NAMES = {name: "Client name", email: "Email", ref: "Policy number", type: "Policy type", docs: "Documents"};
const TYPE_RE = /^(tlc|personal(\s+auto)?|private(\s+auto)?|commercial(\s+auto)?|livery|black\s*car|for[-\s]?hire|fhv|auto|car|home(owners?)?|renters?|bop|gl|general\s+liability|workers?\s*comp(ensation)?|umbrella|motorcycle|limo(usine)?|taxi|medallion|yellow\s*cab|ride\s*share|uber|lyft)$/i;

function normHeader(s){ return String(s||"").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim(); }

// What a header name suggests: a field, "ignore", or "" when it says nothing.
function headerHint(cell){
  const h = normHeader(cell);
  if (!h || h.length > 40 || /@/.test(String(cell))) return "";
  if (/^(#|no|nos|sl|sn|s n|sr|sr no|sl no|serial|serial no|row|id)$/.test(h)) return "ignore";
  if (/\be ?mail\b|\bemail|mail address|^mail$/.test(h)) return "email";
  if (/\b(docs?|documents?|required|requirements?|missing|needed|need|pending|outstanding|checklist|items)\b/.test(h)) return "docs";
  if (/\b(agent|producer|csr|broker|rep|staff|assigned|handled|processor|underwriter)\b/.test(h)) return "ignore";
  if (/\b(type|coverage|lob|line|product|class|use|plan)\b/.test(h)) return "type";
  if (/\b(policy|pol|ref|reference|quote|binder|contract|certificate|cert)\b|#/.test(h)) return "ref";
  if (/\b(name|client|insured|customer|applicant|holder|owner|person)\b/.test(h)) return "name";
  if (/\b(phone|mobile|cell|tel|telephone|contact no|date|dob|status|stage|premium|amount|price|address|zip|vin|notes?|remarks?|comments?|plate|year|make|model|effective|expiry|expiration|state|city)\b/.test(h)) return "ignore";
  return "";
}
function isHeaderRow(cells, codesIn){
  const codes = normalizeCodes(codesIn || DEFAULT_CODES);
  if (cells.some(c => /@/.test(String(c||"")))) return false;
  // headers don't hold policy numbers, dates, phone numbers, long numbers or document codes
  if (cells.some(c => {
    const t = String(c == null ? "" : c).trim();
    if (!t) return false;
    if (/^\d{3,}$/.test(t.replace(/\.0$/, "")) || /^\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}$/.test(t) || /\d{3}[\s.\-)]*\d{3}[\s.\-]?\d{4}/.test(t)) return true;
    const sc = cellScores(t, codes);
    return !!sc && (sc.ref >= .5 || sc.docs >= .5);
  })) return false;
  const hints = cells.map(headerHint);
  const real = hints.filter(h => h && h !== "ignore").length, ign = hints.filter(h => h === "ignore").length;
  return real >= 2 || (real >= 1 && ign >= 1);
}

// How much one cell looks like each field, 0 to 1. Returns null for an empty cell.
function cellScores(raw, codesIn){
  const codes = codesIn && typeof codesIn === "object" ? codesIn : {};
  const c = String(raw == null ? "" : raw).trim();
  if (!c) return null;
  const s = {name: 0, email: 0, ref: 0, type: 0, docs: 0};
  if (/@/.test(c)){
    const em = cleanEmails(c);
    s.email = em && splitEmails(em).every(a => EMAIL_RE.test(a)) ? 1 : em ? .8 : .3;
    return s;
  }
  const d = c.replace(/\.0$/, "");
  if (/^\d+$/.test(d)){                                          // only digits
    if ((d.length >= 6 && d.length <= 9) || d.length >= 12) s.ref = .6;
    else if (d.length === 10 || d.length === 11) s.ref = .1;     // probably a phone number
    return s;
  }
  if (/^\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}$/.test(c)) return s;  // date
  if (/^\+?1?[\s.\-]?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}(\s*(x|ext\.?)\s*\d+)?$/i.test(c)) return s;   // phone
  if (/^[$€£৳]?\s?[\d,]+(\.\d+)?$/.test(c)) return s;             // money
  if (/^[A-Z]{1,6}[-\s]?\d{4,}[A-Z0-9-]*$/i.test(c)) s.ref = .9;
  else if (!/\s/.test(c) && /^[A-Z0-9][A-Z0-9\-\/]{4,24}$/i.test(c) && (c.match(/\d/g) || []).length >= 4) s.ref = .5;
  const items = expandDocs(c, codes), known = items.filter(x => x.known).length;
  // documents that aren't codes: "DMV ABSTRACT" (starts with a code), "INS CARD" (document words)
  const docLike = items.filter(x => x.known || has(codes, String(x.written || "").split(/\s+/)[0].toUpperCase()) || DOC_WORDS.test(x.item)).length;
  if (known){
    const ratio = known / items.length;
    s.docs = ratio < .5 ? .3 : .5 + .3 * ratio + (items.length > 1 || /\(/.test(c) ? .15 : 0);
  }
  if (docLike && !s.ref){
    const ratio = docLike / items.length;
    s.docs = Math.max(s.docs, ratio < .5 ? .3 : .45 + .3 * ratio + (items.length > 1 || /\(/.test(c) ? .1 : 0));
  } else if (!s.docs && /[,;\n]/.test(c) && !s.ref) s.docs = .3;  // a list of things, codes or not
  if (TYPE_RE.test(c)) s.type = .8;
  else if (known === 1 && items.length === 1 && !/\(/.test(c)) s.type = .3;
  const nameShape = /^[A-Za-z][A-Za-z.'\- ]*(,\s*[A-Za-z][A-Za-z.'\- ]*)?$/.test(c);   // "Kiran Sharma" or "Sharma, Kiran"
  if (nameShape && s.docs <= .3 && !docLike) s.docs = 0;
  if (!s.ref && !known && !TYPE_RE.test(c) && nameShape && !STATUS_WORDS.has(c.toLowerCase())){
    const words = c.toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean);
    if (words.some(w => NOT_NAME_WORDS.has(w.replace(/[.']/g, ""))) || docLike) s.name = .1;
    else s.name = words.length >= 2 && words.length <= 6 ? .75 : words.length === 1 ? .55 : .3;
  }
  return s;
}

// rows: data rows; header: header cells or null; fixes: {byHeader:{}, byWidth:{}}; layout: an earlier header layout {fields}
function assignColumns(rows, header, codesIn, fixes, layout){
  const codes = normalizeCodes(codesIn);
  const width = Math.max(header ? header.length : 0, ...rows.map(r => r.length));
  const cols = [];
  for (let i = 0; i < width; i++){
    const vals = rows.map(r => String(r[i] == null ? "" : r[i]).trim());
    const filled = vals.filter(Boolean);
    const sc = {name: 0, email: 0, ref: 0, type: 0, docs: 0};
    let n = 0;
    for (const v of filled){ const s = cellScores(v, codes); if (!s) continue; n++; for (const f of FIELDS) sc[f] += s[f]; }
    if (n) for (const f of FIELDS) sc[f] /= n;
    // client names are different on every row; an agent's name repeats
    if (filled.length >= 3){
      const uniq = new Set(filled.map(v => v.toLowerCase())).size / filled.length;
      if (uniq < .7) sc.name *= .4;
    }
    const head = header ? String(header[i] || "").trim() : "";
    const hint = head ? headerHint(head) : "";
    if (hint === "ignore") for (const f of FIELDS) sc[f] = Math.max(0, sc[f] - .45);
    else if (hint) sc[hint] = sc[hint] + (n ? .5 : 0);            // a header only helps a column that has something in it
    if (!header && layout && Array.isArray(layout.fields) && layout.fields[i] && layout.fields.length === width && layout.fields[i] !== "ignore" && n) sc[layout.fields[i]] += .35;
    let forced = "";
    if (fixes){
      if (head && fixes.byHeader && Object.prototype.hasOwnProperty.call(fixes.byHeader, normHeader(head))) forced = fixes.byHeader[normHeader(head)];
      else if (!header && fixes.byWidth && Array.isArray(fixes.byWidth[width])) forced = fixes.byWidth[width][i] || "ignore";
    }
    if (forced){ for (const f of FIELDS) sc[f] = f === forced ? 9 : 0; }
    cols.push({index: i, header: head, sample: filled[0] || "", scores: sc, forced: !!forced, empty: !filled.length});
  }
  // best score first; each field and each column used once
  const cand = [];
  for (const c of cols) for (const f of FIELDS) if (c.scores[f] >= .3) cand.push({c, f, s: c.scores[f]});
  cand.sort((a, b) => b.s - a.s || FIELDS.indexOf(a.f) - FIELDS.indexOf(b.f) || a.c.index - b.c.index);
  const fields = new Array(width).fill(""), used = new Set(), score = {};
  for (const {c, f, s} of cand){
    if (used.has(f) || fields[c.index]) continue;
    fields[c.index] = f; used.add(f); score[f] = s;
  }
  cols.forEach(c => { c.field = fields[c.index]; });
  // what to ask the person to check: a missing email or documents column, or a weak guess
  const unsure = [], missing = [];
  for (const f of ["name", "email", "docs"]) if (!used.has(f)){
    // nothing that even looks a bit like it: it isn't in the paste, so there's no column to check
    if (cols.some(c => c.scores[f] > .15)) unsure.push(f); else missing.push(f);
  }
  for (const f of used){
    const mine = cols.find(c => c.field === f);
    if (mine.forced) continue;
    if (score[f] < .55) unsure.push(f);
    // another column looks just as much like this field: two names side by side, say
    else if (cols.some(c => c !== mine && !c.forced && c.scores[f] >= .3 && score[f] - c.scores[f] < .1)) unsure.push(f);
  }
  return {fields, columns: cols, unsure: [...new Set(unsure)], missing, width};
}

function mapRow(cells, fields){
  const r = {name:"", email:"", type:"", ref:"", docs:""};
  fields.forEach((f, i) => { if (f && f !== "ignore" && !r[f]) r[f] = String(cells[i] == null ? "" : cells[i]).trim(); });
  if (r.email) r.email = cleanEmails(r.email) || r.email;
  if (r.ref) r.ref = r.ref.replace(/\.0$/, "");
  return r;
}
function rowsToClients(rows, fields){
  return rows.map(cells => mapRow(cells, fields)).filter(r => r.name || r.email || r.docs);
}

// Everything that was pasted → columns and a list of clients.
// opts: {fixes, layout}. For older callers, a plain {headers, fields} layout also works.
function readPaste(text, codes, opts){
  if (opts && Array.isArray(opts.fields)) opts = {layout: opts};
  opts = opts || {};
  const all = parseExcelRows(text);
  const res = {clients: [], header: null, mapped: false, rows: [], fields: [], columns: [], unsure: [], missing: [], width: 0};
  if (!all.length) return res;
  let rows = all, headerCells = null;
  if (isHeaderRow(all[0], codes)){ headerCells = all[0]; rows = all.slice(1); }
  res.rows = rows;
  if (!rows.length){ res.header = {headers: headerCells, fields: []}; return res; }
  const a = assignColumns(rows, headerCells, codes, opts.fixes, opts.layout);
  Object.assign(res, {fields: a.fields, columns: a.columns, unsure: a.unsure, missing: a.missing, width: a.width});
  if (headerCells) res.header = {headers: headerCells.slice(), fields: a.fields.slice()};
  res.mapped = !!headerCells || a.columns.some(c => c.forced);
  res.clients = rowsToClients(rows, a.fields);
  return res;
}

// One row with no header: which cell is which.
function classifyRow(cells, codes){
  const a = assignColumns([cells], null, codes, null, null);
  return mapRow(cells, a.fields);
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
  titleCase, clientName, escHtml, normalizeCodes, splitTopLevel, expandDocs, groupDocLines, fillTemplate, leftoverPlaceholders,
  hasDocumentsSlot, parseISODate, toISODate, addDays, formatDate, buildEmail, splitEmails, cleanEmails, emailProblems,
  parseExcelRows, parseExcelRow, FIELDS, FIELD_NAMES, normHeader, headerHint, isHeaderRow, cellScores, assignColumns, mapRow, rowsToClients, classifyRow, readPaste,
  cleanTemplates, validateSettings};
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.BR = api;
})(this);

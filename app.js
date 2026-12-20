/* BindReady page code. The email and Excel logic lives in logic.js (window.BR). */
"use strict";
const $ = id => document.getElementById(id);
const store = {
  get(k, d){ try { const v = localStorage.getItem("bde:"+k); return v === null ? d : JSON.parse(v); } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem("bde:"+k, JSON.stringify(v)); } catch(e){} },
  has(k){ try { return localStorage.getItem("bde:"+k) !== null; } catch(e){ return false; } },
  del(k){ try { localStorage.removeItem("bde:"+k); } catch(e){} }
};
const today = () => new Date();
const dayKey = d => BR.toISODate(d || today());

/* ---------- saved settings (with upgrade from the first version) ---------- */
let codes = BR.normalizeCodes(store.get("codes2", null) || store.get("codes", BR.DEFAULT_CODES));
if (!Object.keys(codes).length && !store.has("codes2")) codes = BR.normalizeCodes(BR.DEFAULT_CODES);

let templates = BR.cleanTemplates(store.get("templates", null));
if (!templates){
  templates = BR.DEFAULT_TEMPLATES.map(t => Object.assign({}, t));
  const oldS = store.get("tSubj", null), oldB = store.get("tBody", null);   // wording edited in the first version
  if (oldS !== null && oldS !== BR.OLD_DEFAULT_SUBJECT) templates[0].subject = oldS;
  if (oldB !== null) templates[0].body = oldB;
}
let activeTpl = store.get("activeTpl", templates[0].id);
if (!templates.some(t => t.id === activeTpl)) activeTpl = templates[0].id;

let sig = store.get("sig2", "");
let cc = store.get("cc", "megainsurancenyc@gmail.com");
let deadlineDays = store.get("deadlineDays", 3);
let colMap = store.get("colMap", null);
let log = (store.get("log", []) || []).filter(e => e && e.day && (today() - BR.parseISODate(e.day)) < 7*864e5);
store.set("log", log);

/* ---------- clients ---------- */
const blank = () => ({name:"", email:"", ref:"", type:"", docs:"", received:[], sentAt:null});
let clients = [Object.assign(blank(), {name:"John Smith", email:"client@example.com", ref:"FPT000000", docs:"DMV, REG, TITLE\nTLC (DRIVER)"})];
let idx = 0, isExample = true;
let deadline = BR.toISODate(BR.addDays(today(), deadlineDays));
const cur = () => clients[idx];
const tpl = () => templates.find(t => t.id === activeTpl) || templates[0];

function fillFields(){
  const c = cur();
  ["name","email","ref","type","docs"].forEach(k => $(k).value = c[k] || "");
  $("exampleTag").hidden = !isExample;
}
function leaveExample(){ if (isExample){ isExample = false; $("exampleTag").hidden = true; } }

/* ---------- checking one client ---------- */
function evaluate(c){
  const t = tpl();
  const e = BR.buildEmail({name:c.name, ref:c.ref, type:c.type, docs:c.docs, received:c.received, sig,
    subjectTpl:t.subject, bodyTpl:t.body, deadline, today: today(), lang: t.lang}, codes);
  const to = BR.splitEmails(c.email).join(", ");
  const probs = BR.emailProblems(c.email);
  const unknown = e.docs.filter(d => !d.known).length;
  const dup = BR.alreadyEmailed(log, c.email, t.id, dayKey());
  let msg = "";
  if (isExample) msg = "Example — paste a client first";
  else if (!sig.trim()) msg = "Add your signature in Settings";
  else if (!to) msg = "Add the client's email";
  else if (probs.length) msg = "Check the client's email";
  else if (!e.docs.length) msg = "Add the documents";
  else if (!e.hasDocsSlot) msg = "Email text has no {documents}";
  else if (!e.pending.length) msg = "All documents received";
  else if (unknown) msg = unknown === 1 ? "1 code has no meaning" : unknown + " codes have no meaning";
  else if (e.leftovers.length) msg = "Fill in " + e.leftovers.join(", ");
  else if (dup) msg = "Already emailed today";
  return {e, to, probs, unknown, dup, msg};
}

let current = {subject:"", body:"", html:"", to:"", gmailBare:"#", gmailPlain:"#", mailto:"#"};

/* ---------- render ---------- */
function render(){
  const c = cur();
  const r = evaluate(c), e = r.e;
  current = {subject:e.subject, body:e.body, html:e.bodyHtml, to:r.to, docs:e.pending.map(d => d.label)};

  $("oTo").textContent = r.to;
  $("oCc").textContent = cc.trim();
  $("oSubj").textContent = e.subject;
  $("oBody").innerHTML = e.bodyHtml;   // bodyHtml is built from escaped text

  // document chips: click = received
  const chips = $("chips"); chips.textContent = "";
  const rec = new Set(c.received);
  for (const d of e.docs){
    const wrap = document.createElement("span"); wrap.className = "chip-wrap";
    const b = document.createElement("button"); b.type = "button";
    const got = rec.has(d.key);
    b.className = "chip" + (d.known ? "" : " unknown") + (got ? " received" : "");
    b.setAttribute("aria-pressed", String(got));
    b.title = got ? "Received. Click to ask for it again." : "Click when the client has sent this";
    b.textContent = (got ? "✓ " : "") + (d.known ? d.code : d.item) + (d.known && d.who ? " · " + d.who : "");
    b.addEventListener("click", () => {
      const s = new Set(cur().received);
      s.has(d.key) ? s.delete(d.key) : s.add(d.key);
      cur().received = [...s]; leaveExample(); render();
    });
    wrap.appendChild(b);
    if (!d.known){
      const add = document.createElement("button"); add.type = "button"; add.className = "chip-add";
      add.textContent = "+ meaning"; add.title = "Say what " + d.code + " means";
      add.addEventListener("click", () => addCodeRow(d.code, "", "", true));
      wrap.appendChild(add);
    }
    chips.appendChild(wrap);
  }
  $("chipNote").hidden = !e.docs.length;
  $("unknownNote").hidden = !r.unknown;

  $("emailWarn").hidden = !r.probs.length;
  $("emailWarn").textContent = r.probs.join(" ");

  $("dupWarn").hidden = !r.dup;
  if (r.dup) $("dupWarn").textContent = "You already opened a “" + tpl().name + "” email to " + r.to + " today at " + r.dup.time + ". Check it wasn't sent before sending again.";

  const pill = $("readyPill");
  pill.className = "pill " + (r.msg ? "warn" : "ok");
  pill.textContent = r.msg || "Ready to send";

  const url = params => "https://mail.google.com/mail/?" + new URLSearchParams(params).toString().replace(/\+/g,"%20");
  const ccv = cc.trim();
  current.gmailBare = url({view:"cm", fs:"1", to:r.to, cc:ccv, su:e.subject});                 // body pasted with Ctrl+V (keeps bold)
  current.gmailPlain = url({view:"cm", fs:"1", to:r.to, cc:ccv, su:e.subject, body:e.body});    // fallback: plain text, no bold
  const q = [];
  if (ccv) q.push("cc=" + encodeURIComponent(ccv));
  q.push("subject=" + encodeURIComponent(e.subject), "body=" + encodeURIComponent(e.body.replace(/\n/g, "\r\n")));
  current.mailto = "mailto:" + r.to.split(", ").map(encodeURIComponent).join(",") + "?" + q.join("&");
  $("gmailBtn").href = current.gmailBare;
  $("mailtoBtn").href = current.mailto;

  $("nextAfter").hidden = !(clients.length > 1 && c.sentAt && idx < clients.length - 1);
  renderList();
}

function renderList(){
  const many = clients.length > 1;
  $("batch").hidden = !many;
  if (!many) return;
  const sent = clients.filter(c => c.sentAt).length;
  $("batchCount").textContent = sent + " of " + clients.length + " emailed";
  $("prevBtn").disabled = idx === 0;
  $("nextBtn").disabled = idx === clients.length - 1;
  const ul = $("clientList"); ul.textContent = "";
  clients.forEach((c, i) => {
    const r = evaluate(c);
    const li = document.createElement("li");
    const b = document.createElement("button"); b.type = "button";
    b.className = "client" + (i === idx ? " active" : "") + (c.sentAt ? " sent" : r.msg ? " attn" : " ready");
    if (i === idx) b.setAttribute("aria-current", "true");
    const state = c.sentAt ? "Emailed " + c.sentAt : (r.msg || "Ready");
    b.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="cname"></span><span class="cmail mono"></span><span class="cstate"></span>';
    b.querySelector(".cname").textContent = (i + 1) + ". " + (BR.titleCase(c.name) || "No name");
    b.querySelector(".cmail").textContent = c.email || "no email";
    b.querySelector(".cstate").textContent = state;
    b.addEventListener("click", () => select(i));
    li.appendChild(b); ul.appendChild(li);
  });
  const active = ul.querySelector(".active");
  if (active && active.scrollIntoView) active.scrollIntoView({block:"nearest"});
}

function select(i){
  if (i < 0 || i >= clients.length) return;
  idx = i; fillFields(); $("rowNote").hidden = true; render();
}

/* ---------- templates ---------- */
function drawTemplatePickers(){
  for (const sel of [$("tplPick"), $("tplEdit")]){
    sel.textContent = "";
    for (const t of templates){ const o = document.createElement("option"); o.value = t.id; o.textContent = t.name; sel.appendChild(o); }
    sel.value = activeTpl;
  }
  const t = tpl();
  $("tName").value = t.name; $("tLang").value = t.lang; $("tSubj").value = t.subject; $("tBody").value = t.body;
  $("tplDelete").disabled = templates.length < 2;
}
function saveTemplates(){ store.set("templates", templates); store.set("activeTpl", activeTpl); }
function pickTemplate(id){ activeTpl = id; saveTemplates(); drawTemplatePickers(); render(); }
$("tplPick").addEventListener("change", e => pickTemplate(e.target.value));
$("tplEdit").addEventListener("change", e => pickTemplate(e.target.value));
$("tName").addEventListener("input", () => { tpl().name = $("tName").value || "Untitled"; saveTemplates();
  [$("tplPick"), $("tplEdit")].forEach(s => { const o = s.querySelector('option[value="' + activeTpl + '"]'); if (o) o.textContent = tpl().name; }); render(); });
$("tLang").addEventListener("change", () => { tpl().lang = $("tLang").value; saveTemplates(); render(); });
$("tSubj").addEventListener("input", () => { tpl().subject = $("tSubj").value; saveTemplates(); render(); });
$("tBody").addEventListener("input", () => { tpl().body = $("tBody").value; saveTemplates(); render(); });
$("tplAdd").addEventListener("click", () => {
  const id = "t" + Date.now().toString(36);
  templates.push({id, name: "New template", lang: "en", subject: tpl().subject, body: tpl().body});
  pickTemplate(id); $("tName").focus(); $("tName").select();
});
$("tplDelete").addEventListener("click", () => {
  if (templates.length < 2) return;
  const name = tpl().name;
  templates = templates.filter(t => t.id !== activeTpl);
  pickTemplate(templates[0].id); flash("Deleted “" + name + "”");
});
$("resetTemplate").addEventListener("click", () => {
  templates = BR.DEFAULT_TEMPLATES.map(t => Object.assign({}, t));
  pickTemplate(templates[0].id); flash("Email wording reset");
});

/* ---------- document codes ---------- */
function drawCodes(){
  $("codeList").textContent = "";
  Object.keys(codes).forEach(c => addCodeRow(c, codes[c].name, codes[c].note, false));
  checkDupCodes();
}
function checkDupCodes(){
  const seen = new Map(), dups = new Set();
  $("codeList").querySelectorAll(".coderow").forEach(row => {
    const inp = row.querySelector(".c"), c = inp.value.trim().toUpperCase();
    inp.removeAttribute("aria-invalid");
    if (!c) return;
    if (seen.has(c)){ dups.add(c); inp.setAttribute("aria-invalid", "true"); seen.get(c).setAttribute("aria-invalid", "true"); }
    else seen.set(c, inp);
  });
  $("dupCodes").hidden = !dups.size;
  $("dupCodes").textContent = dups.size ? [...dups].join(", ") + (dups.size > 1 ? " are" : " is") + " listed twice. Only the last one is used." : "";
}
function saveCodes(){
  const next = {};
  $("codeList").querySelectorAll(".coderow").forEach(row => {
    const c = row.querySelector(".c").value.trim().toUpperCase();
    const m = row.querySelector(".m").value.trim();
    const n = row.querySelector(".n").value.trim();
    if (c && m) next[c] = {name: m, note: n};
  });
  codes = next; store.set("codes2", codes); checkDupCodes(); render();
}
let rowId = 0;
function addCodeRow(code, meaning, note, focus){
  const list = $("codeList");
  if (focus){
    openDrawer();
    const existing = [...list.querySelectorAll(".coderow")].find(r => code && r.querySelector(".c").value.trim().toUpperCase() === code);
    if (existing){ existing.querySelector(".m").focus(); return; }
  }
  rowId++;
  const row = document.createElement("div"); row.className = "coderow";
  row.innerHTML = '<input class="c mono" aria-label="Code" id="code-c-'+rowId+'" placeholder="CODE">'
    + '<input class="m" aria-label="What the client should send" id="code-m-'+rowId+'" placeholder="e.g. Vehicle Registration">'
    + '<input class="n" aria-label="Tip for the client" id="code-n-'+rowId+'" placeholder="e.g. Front and back">'
    + '<button type="button" class="icon-btn" aria-label="Remove this code" title="Remove"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button>';
  row.querySelector(".c").value = code; row.querySelector(".m").value = meaning; row.querySelector(".n").value = note || "";
  row.querySelectorAll("input").forEach(inp => inp.addEventListener("input", saveCodes));
  row.querySelector("button").addEventListener("click", () => { row.remove(); saveCodes(); });
  list.appendChild(row);
  if (focus){ row.scrollIntoView({block:"nearest"}); row.querySelector(code ? ".m" : ".c").focus(); }
}
$("addCode").addEventListener("click", () => addCodeRow("", "", "", true));
$("resetCodes").addEventListener("click", () => { codes = BR.normalizeCodes(BR.DEFAULT_CODES); store.set("codes2", codes); drawCodes(); render(); flash("Document codes reset"); });

/* ---------- Excel columns ---------- */
const COL_NAMES = {name:"Client name", email:"Email", ref:"Policy number", type:"Policy type", docs:"Documents"};
const colLetter = i => { let s = ""; i++; while (i > 0){ const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function drawColInfo(){
  if (!colMap){
    $("colInfo").textContent = "Not learned yet. Copy a block that includes the header row once, and BindReady will remember which column is which. Until then it guesses from what's in each cell.";
    $("colForget").disabled = true; return;
  }
  const parts = colMap.fields.map((f, i) => f ? COL_NAMES[f] + " = column " + colLetter(i) + " (“" + colMap.headers[i] + "”)" : "").filter(Boolean);
  $("colInfo").textContent = "Using your header row: " + parts.join("; ") + ".";
  $("colForget").disabled = false;
}
$("colForget").addEventListener("click", () => { colMap = null; store.del("colMap"); drawColInfo(); flash("Columns forgotten. BindReady will guess again."); });

/* ---------- paste from Excel ---------- */
function fillFromPaste(raw){
  if (!String(raw).trim()) return;
  const res = BR.readPaste(raw, codes, colMap);
  if (res.header){ colMap = res.header; store.set("colMap", colMap); drawColInfo(); }
  const note = $("rowNote");
  note.hidden = false;
  $("rowPaste").value = "";
  if (!res.clients.length){
    note.classList.add("bad");
    note.textContent = res.header ? "Got the header row, but no clients under it. Copy the header together with the client rows." : "That didn't look like a client row. Type the details below instead.";
    return;
  }
  isExample = false;
  clients = res.clients.map(r => Object.assign(blank(), r));
  idx = 0; fillFields();
  note.classList.remove("bad");
  const how = res.mapped ? " using your header row" : "";
  if (clients.length > 1){
    note.textContent = "✓ Found " + clients.length + " clients" + how + ". Work down the list; each one is ticked when you open its email.";
  } else {
    const c = clients[0], filled = [];
    if (c.name) filled.push("name"); if (c.email) filled.push("email"); if (c.ref) filled.push("policy number");
    if (c.type) filled.push("policy type"); if (c.docs) filled.push("documents");
    note.textContent = "✓ Filled in " + filled.join(", ") + how + (filled.length < 4 ? ". Add anything missing below." : ".");
  }
  render();
}
$("rowPaste").addEventListener("input", () => { const v = $("rowPaste").value; if (/[\t\n]/.test(v)) fillFromPaste(v); });
document.addEventListener("paste", e => {
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") && t.id !== "rowPaste") return;
  if (!$("drawer").hidden || $("setup").open) return;
  const text = e.clipboardData && e.clipboardData.getData("text");
  if (!text) return;
  e.preventDefault();
  fillFromPaste(text);
});

/* ---------- client fields ---------- */
["name","email","ref","type","docs"].forEach(id => $(id).addEventListener("input", () => {
  leaveExample(); $("rowNote").hidden = true;
  cur()[id] = $(id).value;
  if (id === "docs"){   // forget "received" for documents no longer listed
    const keys = new Set(BR.expandDocs(cur().docs, codes).map(d => d.key));
    cur().received = cur().received.filter(k => keys.has(k));
  }
  render();
}));
function newClient(){
  clients = [blank()]; idx = 0; leaveExample(); fillFields(); $("rowNote").hidden = true; render();
  $("rowPaste").focus(); flash("Ready for the next client. Press Ctrl+V to paste their row.");
}
$("clearBtn").addEventListener("click", newClient);
$("prevBtn").addEventListener("click", () => select(idx - 1));
$("nextBtn").addEventListener("click", () => select(idx + 1));
$("nextAfter").addEventListener("click", () => select(idx + 1));

$("deadline").value = deadline;
$("deadline").addEventListener("input", () => { deadline = $("deadline").value; render(); });

/* ---------- your details ---------- */
$("sig").value = sig; $("cc").value = cc; $("deadlineDays").value = deadlineDays;
$("sig").addEventListener("input", () => { sig = $("sig").value; store.set("sig2", sig); store.set("setupDone", true); render(); });
$("cc").addEventListener("input", () => { cc = $("cc").value; store.set("cc", cc); render(); });
$("deadlineDays").addEventListener("input", () => {
  const n = Math.round(Number($("deadlineDays").value));
  if (!Number.isFinite(n) || n < 0 || n > 60) return;
  deadlineDays = n; store.set("deadlineDays", n);
  deadline = BR.toISODate(BR.addDays(today(), n)); $("deadline").value = deadline; render();
});

/* ---------- toast + copy ---------- */
function flash(msg, ms){
  const t = $("status"); t.textContent = msg; t.classList.add("show");
  clearTimeout(flash.t); flash.t = setTimeout(() => t.classList.remove("show"), ms || 2400);
}
async function copyText(t, label){
  try { await navigator.clipboard.writeText(t); flash(label + " copied"); }
  catch(e){
    const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch(_){}
    ta.remove();
    flash(ok ? label + " copied" : "Couldn't copy. Select the text and copy it by hand.");
  }
}
// Copies formatted text (bold kept) synchronously, so it works right before Gmail opens in a new tab.
function copyRich(html){
  const box = document.createElement("div");
  box.contentEditable = "true";
  box.style.cssText = "position:fixed;left:-9999px;top:0;white-space:normal;font-family:Arial,sans-serif;font-size:14px;color:#000;background:#fff";
  box.innerHTML = html;
  document.body.appendChild(box);
  const sel = window.getSelection(), range = document.createRange();
  range.selectNodeContents(box); sel.removeAllRanges(); sel.addRange(range);
  let ok = false; try { ok = document.execCommand("copy"); } catch(_){}
  sel.removeAllRanges(); box.remove();
  return ok;
}

/* ---------- opening the email + log ---------- */
function recordOpened(){
  const c = cur(), now = today();
  if (isExample || !current.to) return;
  const time = now.toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"});
  c.sentAt = time;
  log.push({day: dayKey(now), time, name: BR.titleCase(c.name), email: current.to, ref: c.ref, type: c.type,
    template: tpl().name, templateId: tpl().id, docs: current.docs});
  store.set("log", log);
  drawLog();
}
function onGmail(){
  const ok = copyRich(current.html);
  $("gmailBtn").href = ok ? current.gmailBare : current.gmailPlain;   // runs before the link opens
  recordOpened(); render();
  $("gmailBtn").href = ok ? current.gmailBare : current.gmailPlain;
  const more = clients.length > 1 && idx < clients.length - 1 ? " Then come back and press Alt+↓ for the next client." : "";
  flash((ok ? "Email copied. In Gmail, click in the message box and press Ctrl+V." : "Gmail opened with plain text. Bold couldn't be copied in this browser.") + more, 7000);
}
$("gmailBtn").addEventListener("click", onGmail);
$("gmailBtn").addEventListener("auxclick", e => { if (e.button === 1) onGmail(); });   // middle-click
$("mailtoBtn").addEventListener("click", () => { recordOpened(); render(); flash("Opening your mail app…"); });
document.querySelectorAll("[data-copy]").forEach(b => b.addEventListener("click", () => {
  const k = b.dataset.copy;
  if (k === "subject") copyText(current.subject, "Subject");
  if (k === "body"){ if (copyRich(current.html)) flash("Email copied with bold. Paste it into your email."); else copyText(current.body, "Email text"); }
  if (k === "to") copyText(current.to || "", "Client email");
}));

function drawLog(){
  const rows = log.filter(e => e.day === dayKey());
  $("logCount").textContent = String(rows.length);
  $("logEmpty").hidden = !!rows.length;
  $("logWrap").hidden = !rows.length;
  $("logCopy").disabled = !rows.length;
  $("logClear").disabled = !log.length;
  const tb = $("logBody"); tb.textContent = "";
  for (const e of rows.slice().reverse()){
    const tr = document.createElement("tr");
    for (const v of [e.time, e.name, e.email, e.ref, e.template, (e.docs||[]).join(", ")]){
      const td = document.createElement("td"); td.textContent = v || "—"; tr.appendChild(td);
    }
    tb.appendChild(tr);
  }
}
$("logCopy").addEventListener("click", () => copyText(BR.logToTsv(log.filter(e => e.day === dayKey())), "Today's list"));
$("logClear").addEventListener("click", () => { log = []; store.set("log", log); clients.forEach(c => c.sentAt = null); drawLog(); render(); flash("Log cleared"); });

/* ---------- share settings ---------- */
$("exportBtn").addEventListener("click", () => {
  const data = {app: "BindReady", version: 2, exported: new Date().toISOString(), codes, templates, cc, deadlineDays};
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}));
  a.download = "BindReady-settings.json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  flash("Settings file saved");
});
$("importFile").addEventListener("change", async () => {
  const f = $("importFile").files[0]; $("importFile").value = "";
  if (!f) return;
  try {
    if (f.size > 500000) throw new Error("That file is too big to be a settings file.");
    const s = BR.validateSettings(JSON.parse(await f.text()));
    const got = [];
    if (s.codes){ codes = s.codes; store.set("codes2", codes); drawCodes(); got.push("codes"); }
    if (s.templates){ templates = s.templates; activeTpl = templates[0].id; saveTemplates(); drawTemplatePickers(); got.push("wording"); }
    if (s.cc !== undefined){ cc = s.cc; $("cc").value = cc; store.set("cc", cc); got.push("CC"); }
    if (s.deadlineDays !== undefined){ deadlineDays = s.deadlineDays; $("deadlineDays").value = deadlineDays; store.set("deadlineDays", deadlineDays); got.push("reply-by days"); }
    render(); flash("Loaded " + got.join(", ") + " from the file");
  } catch(err){
    flash(err instanceof SyntaxError ? "That file couldn't be read." : err.message, 5000);
  }
});

/* ---------- first visit ---------- */
function maybeSetup(){
  if (store.get("setupDone", false) || store.has("sig2")) return;
  $("setupSig").value = ""; $("setupCc").value = cc;
  if ($("setup").showModal) $("setup").showModal();
}
$("setupForm").addEventListener("submit", e => {
  const s = $("setupSig").value.trim();
  if (!s){ e.preventDefault(); $("setupSig").focus(); return; }
  sig = s; cc = $("setupCc").value.trim();
  store.set("sig2", sig); store.set("cc", cc); store.set("setupDone", true);
  $("sig").value = sig; $("cc").value = cc; render(); flash("Saved. Now copy a client's row in Excel and press Ctrl+V here.", 5000);
});
$("setupLater").addEventListener("click", () => { $("setup").close(); store.set("setupDone", true); });

/* ---------- guide ---------- */
function setGuide(show){
  $("howto").hidden = !show;
  $("guideBtn").setAttribute("aria-expanded", String(show));
  store.set("howtoClosed", !show);
}
setGuide(!store.get("howtoClosed", false));
$("guideHide").addEventListener("click", () => setGuide(false));
$("guideBtn").addEventListener("click", () => {
  const show = $("howto").hidden; setGuide(show);
  if (show) $("howto").scrollIntoView({behavior:"smooth", block:"start"});
});

/* ---------- light / dark ---------- */
const THEMES = ["auto", "light", "dark"], THEME_NAMES = {auto: "Auto", light: "Light", dark: "Dark"};
let theme = store.get("theme", "auto");
function applyTheme(){
  if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  $("themeLabel").textContent = THEME_NAMES[theme];
  $("themeBtn").setAttribute("aria-label", "Colour mode: " + THEME_NAMES[theme] + ". Click to change.");
}
$("themeBtn").addEventListener("click", () => { theme = THEMES[(THEMES.indexOf(theme) + 1) % 3]; store.set("theme", theme); applyTheme(); });
applyTheme();

/* ---------- settings drawer ---------- */
let lastFocus = null;
function openDrawer(){
  if (!$("drawer").hidden) return;
  lastFocus = document.activeElement;
  $("drawer").hidden = false; $("scrim").hidden = false;
  document.body.style.overflow = "hidden";
  $("settingsBtn").setAttribute("aria-expanded", "true");
  $("drawerClose").focus();
}
function closeDrawer(){
  if ($("drawer").hidden) return;
  $("drawer").hidden = true; $("scrim").hidden = true;
  document.body.style.overflow = "";
  $("settingsBtn").setAttribute("aria-expanded", "false");
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
$("settingsBtn").addEventListener("click", openDrawer);
$("drawerClose").addEventListener("click", closeDrawer);
$("scrim").addEventListener("click", closeDrawer);

/* ---------- keyboard ---------- */
document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeDrawer();
  if (e.key === "Tab" && !$("drawer").hidden){            // keep keyboard focus inside the drawer
    const f = [...$("drawer").querySelectorAll("button,input,textarea,select,label.file-btn")].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]){ e.preventDefault(); f[f.length-1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length-1]){ e.preventDefault(); f[0].focus(); }
  }
  if ($("setup").open || !$("drawer").hidden) return;
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter"){ e.preventDefault(); $("gmailBtn").click(); }
  else if (e.altKey && !e.ctrlKey && e.key === "ArrowDown"){ e.preventDefault(); select(idx + 1); }
  else if (e.altKey && !e.ctrlKey && e.key === "ArrowUp"){ e.preventDefault(); select(idx - 1); }
  else if (e.altKey && !e.ctrlKey && (e.key === "n" || e.key === "N" || e.code === "KeyN")){ e.preventDefault(); newClient(); }
});

/* ---------- start ---------- */
drawCodes();
drawTemplatePickers();
drawColInfo();
drawLog();
fillFields();
render();
maybeSetup();

// Works offline and can be installed as an app (only on https or this computer).
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")){
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

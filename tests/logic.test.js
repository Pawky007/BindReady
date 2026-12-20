// Run with: npm test   (or: node --test)
const test = require("node:test");
const assert = require("node:assert/strict");
const BR = require("../logic.js");
const C = BR.DEFAULT_CODES;
const labels = s => BR.expandDocs(s, C).map(d => d.label);

test("brackets keep slashes and commas together", () => {
  assert.deepEqual(labels("DL (OWNER/DRIVER)"), ["Driver's License – Owner / Driver"]);
  assert.deepEqual(labels("DL (John, Mary)"), ["Driver's License – John, Mary"]);
  assert.deepEqual(labels("DMV, REG/TITLE\nTLC (DRIVER)"),
    ["DMV Abstract (Driving Record)", "Vehicle Registration", "Vehicle Title", "TLC License – Driver"]);
});

test("old-style codes (plain text) still work", () => {
  assert.deepEqual(BR.expandDocs("REG", {REG: "Registration"}).map(d => d.label), ["Registration"]);
});

test("a type column holding a code doesn't steal the documents", () => {
  const r = BR.classifyRow(["1", "Fokrul Islam", "a@gmail.com", "TLC", "FPT022058", "DMV, REG"], C);
  assert.equal(r.docs, "DMV, REG"); assert.equal(r.type, "TLC"); assert.equal(r.name, "Fokrul Islam"); assert.equal(r.ref, "FPT022058");
  const tie = BR.classifyRow(["Ann Lee", "a@x.com", "TLC", "TLC (DRIVER)"], C);
  assert.equal(tie.docs, "TLC (DRIVER)");
});

test("policy numbers made only of digits are kept; row numbers and phones are not", () => {
  const r = BR.classifyRow(["7", "Jane Doe", "j@x.com", "12345678", "9175551234", "DMV"], C);
  assert.equal(r.ref, "12345678");
});

test("a status column before the name isn't used as the name", () => {
  const r = BR.classifyRow(["Pending", "Jane Doe", "j@x.com", "FPT1234", "DMV"], C);
  assert.equal(r.name, "Jane Doe"); assert.equal(r.type, "");
});

test("names", () => {
  assert.deepEqual(["MCDONALD", "o'brien", "md. abdul karim", "de la cruz"].map(BR.titleCase),
    ["McDonald", "O'Brien", "Md. Abdul Karim", "De La Cruz"]);
});

test("multi-row paste with quoted multi-line cells", () => {
  const rows = BR.parseExcelRows('A\tb@c.com\t"DMV\nREG"\r\nB\td@e.com\tTITLE\n\n');
  assert.deepEqual(rows, [["A", "b@c.com", "DMV\nREG"], ["B", "d@e.com", "TITLE"]]);
});

test("header row is detected and mapped by name", () => {
  const text = "S/N\tInsured Name\tPolicy Type\tPolicy #\tClient Email\tDocs Needed\n" +
               "1\tFokrul Islam\tTLC\tFPT022058\tfokrul@gmail.com\tDMV, REG\n" +
               "2\tJane Doe\tPersonal Auto\t12345678\tjane@x.com\tDL (OWNER)\n";
  const res = BR.readPaste(text, C, null);
  assert.ok(res.header); assert.equal(res.clients.length, 2);
  assert.deepEqual(res.header.fields, ["", "name", "type", "ref", "email", "docs"]);
  assert.deepEqual(res.clients[0], {name: "Fokrul Islam", email: "fokrul@gmail.com", type: "TLC", ref: "FPT022058", docs: "DMV, REG"});
  // later, a single row without the header uses the saved layout
  const one = BR.readPaste("3\tAl Amin\tTLC\tFPT9\tal@x.com\tTLC (DRIVER)", C, res.header);
  assert.ok(one.mapped); assert.equal(one.clients[0].ref, "FPT9"); assert.equal(one.clients[0].docs, "TLC (DRIVER)");
  // a row that doesn't fit the saved layout falls back to guessing
  const odd = BR.readPaste("Al Amin\tal@x.com\tDMV", C, res.header);
  assert.equal(odd.mapped, false); assert.equal(odd.clients[0].email, "al@x.com");
});

test("data rows are not mistaken for a header", () => {
  assert.equal(BR.detectHeader(["Fokrul Islam", "fokrul@gmail.com", "DMV, REG"]), null);
});

test("email: grouping, owner first, notes, bold", () => {
  const e = BR.buildEmail({name: "fokrul islam", ref: "FPT1", docs: "TLC (DRIVER), DL (OWNER), REG (OWNER)", sig: "Abrar"}, C);
  assert.deepEqual(e.lines.map(l => l.text), ["Driver's License, Vehicle Registration for Fokrul Islam", "TLC License for your driver"]);
  assert.match(e.body, /- Driver's License: Front and back, not expired/);
  assert.match(e.bodyHtml, /<b>Driver's License, Vehicle Registration for Fokrul Islam<\/b>/);
  assert.equal(e.subject, "Required Documents for FPT1");
  assert.deepEqual(e.leftovers, []);
});

test("received documents are left out; all received is reported", () => {
  const e = BR.buildEmail({name: "a", docs: "DMV, REG", received: ["vehicle registration"]}, C);
  assert.deepEqual(e.pending.map(d => d.code), ["DMV"]);
  assert.doesNotMatch(e.body, /Vehicle Registration/);
  const all = BR.buildEmail({name: "a", docs: "DMV", received: ["dmv abstract (driving record)"]}, C);
  assert.equal(all.pending.length, 0); assert.match(all.body, /all documents received/);
});

test("placeholders: deadline, date, type, missing {documents}, leftovers", () => {
  const rem = BR.DEFAULT_TEMPLATES.find(t => t.id === "reminder");
  const e = BR.buildEmail({name: "a", ref: "X1", docs: "DMV", subjectTpl: rem.subject, bodyTpl: rem.body, deadline: "2026-12-23"}, C);
  assert.match(e.body, /by Wednesday, December 23, 2026/);
  const noDl = BR.buildEmail({name: "a", docs: "DMV", subjectTpl: rem.subject, bodyTpl: rem.body}, C);
  assert.deepEqual(noDl.leftovers, ["{deadline}"]);
  const t = BR.buildEmail({name: "a", docs: "DMV", type: "TLC", bodyTpl: "{type} {date} {documents}", today: new Date(2026, 11, 20)}, C);
  assert.match(t.body, /^TLC Sunday, December 20, 2026/);
  assert.equal(BR.buildEmail({name: "a", docs: "DMV", bodyTpl: "Hi {name}"}, C).hasDocsSlot, false);
});

test("subjects tidy up when the policy number is empty", () => {
  const sub = id => { const t = BR.DEFAULT_TEMPLATES.find(x => x.id === id); return BR.buildEmail({name: "a", docs: "DMV", subjectTpl: t.subject, bodyTpl: t.body}, C).subject; };
  assert.equal(sub("new"), "Required Documents");
  assert.equal(sub("renewal"), "Documents Needed");
  assert.equal(sub("endorsement"), "Documents Needed for Your Policy Change");
});

test("Bangla template uses Bangla dates", () => {
  const t = BR.DEFAULT_TEMPLATES.find(x => x.id === "bn-new");
  const e = BR.buildEmail({name: "a", docs: "DMV", subjectTpl: t.subject, bodyTpl: t.body, deadline: "2026-12-23", lang: "bn"}, C);
  assert.match(e.body, /২৩/); assert.match(e.body, /DMV Abstract/);
});

test("html is escaped", () => {
  const e = BR.buildEmail({name: "<img src=x onerror=alert(1)>", docs: "<b>X</b>", sig: "<script>"}, C);
  assert.doesNotMatch(e.bodyHtml, /<img|<script|<b>X/);
});

test("log: duplicates and Excel rows", () => {
  const log = [{day: "2026-12-20", time: "10:00", name: "A", email: "a@x.com", ref: "P1", template: "New policy", templateId: "new", docs: ["DMV, x"]}];
  assert.ok(BR.alreadyEmailed(log, "A@X.com", "new", "2026-12-20"));
  assert.equal(BR.alreadyEmailed(log, "a@x.com", "reminder", "2026-12-20"), null);
  assert.equal(BR.alreadyEmailed(log, "a@x.com", "new", "2026-12-21"), null);
  const tsv = BR.logToTsv(log).split("\n");
  assert.equal(tsv[1], "2026-12-20\t10:00\tA\ta@x.com\tP1\tNew policy\tDMV, x");
});

test("settings file is checked", () => {
  assert.throws(() => BR.validateSettings({foo: 1}), /isn't a BindReady/);
  const s = BR.validateSettings({app: "BindReady", codes: {reg: "Registration"}, cc: " a@x.com ", templates: [{name: "T", subject: "S", body: "B"}], sig: "never imported"});
  assert.deepEqual(s.codes, {REG: {name: "Registration", note: ""}});
  assert.equal(s.cc, "a@x.com"); assert.equal(s.templates[0].lang, "en"); assert.equal(s.sig, undefined);
});

test("email typos", () => {
  assert.deepEqual(BR.emailProblems("a@gmial.com"), ["a@gmial.com looks like a typo. Did you mean @gmail.com?"]);
});

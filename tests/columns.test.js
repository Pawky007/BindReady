// Column order must not matter. Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const BR = require("../logic.js");
const C = BR.DEFAULT_CODES;

const HEAD = ["S/N", "Insured Name", "Policy Type", "Policy #", "Client Email", "Phone", "Docs Needed", "Status", "Agent"];
const ROWS = [
  ["1", "FOKRUL ISLAM", "TLC", "FPT022058", "fokrul@gmail.com", "(917) 555-1234", "DMV, REG, DL (OWNER)", "Pending", "Abrar"],
  ["2", "Jane Doe", "Personal Auto", "12345678", "jane@gmail.com", "9175550000", "TITLE", "Done", "Sam"],
  ["3", "Al Amin", "TLC", "FPT9001", "al.amin@yahoo.com", "", "TLC (DRIVER)", "Waiting", "Abrar"],
  ["4", "Md Karim", "Commercial", "CAP-123456", "karim@x.com", "347-555-1111", "REG, DDC", "New", "Sam"]
];
const COL = {name: 1, type: 2, ref: 3, email: 4, docs: 6};
const KEY = ["name", "email", "ref", "docs"];

function* permutations(a){
  if (a.length <= 1){ yield a.slice(); return; }
  for (let i = 0; i < a.length; i++){
    const rest = a.slice(0, i).concat(a.slice(i + 1));
    for (const p of permutations(rest)) yield [a[i]].concat(p);
  }
}
const tsv = rows => rows.map(r => r.join("\t")).join("\n");
function expectRight(res, order, label){
  assert.equal(res.clients.length, ROWS.length, label + " client count");
  res.clients.forEach((got, k) => {
    for (const f of KEY) if (order.includes(COL[f])) assert.equal(got[f], ROWS[k][COL[f]], `${label} order ${order.join("")} row ${k + 1} ${f}`);
  });
}

test("every order of 7 columns, with the header", () => {
  let n = 0;
  for (const order of permutations([0, 1, 2, 3, 4, 6, 8])){
    const res = BR.readPaste(tsv([order.map(i => HEAD[i]), ...ROWS.map(r => order.map(i => r[i]))]), C, null);
    expectRight(res, order, "header"); n++;
  }
  assert.equal(n, 5040);
});

test("every order of 7 columns, without the header", () => {
  for (const order of permutations([0, 1, 3, 4, 5, 6, 8])){
    expectRight(BR.readPaste(tsv(ROWS.map(r => order.map(i => r[i]))), C, null), order, "no header");
  }
});

test("one row, no header, every order of the main columns", () => {
  for (const order of permutations([1, 2, 3, 4, 6])){
    for (const r of ROWS){
      const got = BR.classifyRow(order.map(i => r[i]), C);
      for (const f of KEY) assert.equal(got[f], r[COL[f]], `single ${order.join("")} ${f}`);
    }
  }
});

test("columns left out or added at either end", () => {
  const r = ROWS[0];
  for (const cells of [r.slice(1), r.slice(1, 7), ["x"].concat(r), r.concat(["extra", "12/20/2026"])]){
    const got = BR.classifyRow(cells, C);
    assert.equal(got.email, "fokrul@gmail.com"); assert.equal(got.ref, "FPT022058"); assert.equal(got.docs, "DMV, REG, DL (OWNER)"); assert.equal(got.name, "FOKRUL ISLAM");
  }
});

test("unusual header names", () => {
  const res = BR.readPaste("No.\tCustomer\tE mail address\tPol No\tPending items\tCSR\n1\tJane Doe\tjane@gmail.com\tFPT1\tDMV\tSam", C, null);
  assert.deepEqual(res.clients[0], {name: "Jane Doe", email: "jane@gmail.com", ref: "FPT1", type: "", docs: "DMV"});
});

test("what's in a column beats a wrong header", () => {
  // the "Email" header sits over phone numbers; the real emails are under "Contact"
  const res = BR.readPaste("Name\tEmail\tContact\tDocs\nJane Doe\t917-555-0000\tjane@gmail.com\tDMV\nAl Amin\t917-555-1111\tal@x.com\tREG", C, null);
  assert.equal(res.clients[0].email, "jane@gmail.com"); assert.equal(res.clients[1].email, "al@x.com");
});

test("documents written out in words still land in documents (with a header)", () => {
  const res = BR.readPaste("Client\tEmail\tMissing\nJane Doe\tjane@gmail.com\tPassport, utility bill", C, null);
  assert.equal(res.clients[0].docs, "Passport, utility bill");
});

test("two name columns on one row are flagged for checking", () => {
  const res = BR.readPaste("Rina Akter\tAl Amin\tal@x.com\tTLC (DRIVER)", C, null);
  assert.ok(res.unsure.includes("name"));
  const sure = BR.readPaste("Al Amin\tal@x.com\tTLC (DRIVER)", C, null);
  assert.deepEqual(sure.unsure, []);
});

test("a correction always wins, by header name or by row width", () => {
  const byHeader = BR.readPaste("Agent\tClient\tEmail\tDocs\nRina Akter\tAl Amin\tal@x.com\tDMV", C, {fixes: {byHeader: {agent: "name", client: "ignore"}}});
  assert.equal(byHeader.clients[0].name, "Rina Akter");
  const byWidth = BR.readPaste("Rina Akter\tAl Amin\tal@x.com\tDMV", C, {fixes: {byWidth: {4: ["ignore", "name", "email", "docs"]}}});
  assert.equal(byWidth.clients[0].name, "Al Amin"); assert.ok(byWidth.columns[1].forced); assert.deepEqual(byWidth.unsure, []);
});

test("a real row: no header, notes in brackets, call notes, no email address", () => {
  const row = "37\tSINGH MANDEEP\tB621580\t03/01/2027\tOWNER DRIVER\tREG (In JAN)\tFORWARD TO VOICEMAIL\tEmail " + "\t".repeat(20);
  const res = BR.readPaste(row, C, null);
  assert.equal(res.header, null, "the row is data, not a header");
  assert.deepEqual(res.clients[0], {name: "SINGH MANDEEP", email: "", type: "", ref: "B621580", docs: "REG (In JAN)"});
  assert.deepEqual(res.unsure, []); assert.deepEqual(res.missing, ["email"]);
  const e = BR.buildEmail({name: res.clients[0].name, ref: res.clients[0].ref, docs: res.clients[0].docs}, C);
  assert.deepEqual(e.lines.map(l => l.text), ["Vehicle Registration (In JAN)"]);
});

test("brackets: people versus notes", () => {
  const L = s => BR.expandDocs(s, C).map(d => d.label);
  assert.deepEqual(L("DL (front and back)"), ["Driver's License (front and back)"]);
  assert.deepEqual(L("REG (by 12/30)"), ["Vehicle Registration (by 12/30)"]);
  assert.deepEqual(L("DL (Owner/Driver)"), ["Driver's License – Owner", "Driver's License – Driver"]);
  assert.deepEqual(L("DL (Karim)"), ["Driver's License – Karim"]);
});

test("call notes and roles are never the client's name", () => {
  for (const cell of ["OWNER DRIVER", "FORWARD TO VOICEMAIL", "Email", "Left message", "No answer", "Call back"]){
    const got = BR.classifyRow(["Jane Doe", cell, "jane@x.com", "DMV"], C);
    assert.equal(got.name, "Jane Doe", cell);
    const got2 = BR.classifyRow([cell, "Jane Doe", "jane@x.com", "DMV"], C);
    assert.equal(got2.name, "Jane Doe", cell + " first");
  }
});

test("office-style rows are read with no questions (400 variations)", () => {
  const names = ["SINGH MANDEEP", "HOSSAIN MD ABUL", "KAUR JASPREET", "RAHMAN", "GARCIA LUIS", "AHMED SHAKIL", "PATEL", "LI WEI", "BILL SMITH"];
  const pols = ["B621580", "FPT022058", "CAP-123456", "12345678", "B77231", "TLC991234"];
  const roles = ["OWNER DRIVER", "OWNER", "DRIVER", "OWNER & DRIVER", "", ""];
  const docs = ["REG (In JAN)", "DL, DMV", "TLC", "DDC (OWNER)", "TITLE", "REG, TITLE (front and back)", "DMV ABSTRACT", "INS CARD", "TLC (DRIVER), DL"];
  const calls = ["FORWARD TO VOICEMAIL", "LEFT VM", "CALLED", "TEXT SENT", "NO ANSWER", "", "SPOKE WITH CLIENT", "WILL SEND"];
  const how = ["Email", "Text", "Call", "Email", "WhatsApp"];
  const mails = ["mandeep@gmail.com", "", "abul.h@yahoo.com", "", ""];
  for (let i = 0; i < 400; i++){
    const r = [String(i + 1), names[i % 9], pols[i % 6], "03/0" + (1 + i % 9) + "/2027", roles[i % 6], docs[i % 9], calls[i % 8], how[i % 5], mails[i % 5]];
    const res = BR.readPaste(r.join("\t") + "\t".repeat(10), C, null);
    const c = res.clients[0];
    assert.deepEqual(res.unsure, [], r.join(" | "));
    assert.equal(c.name, r[1], r.join(" | ")); assert.equal(c.ref, r[2]); assert.equal(c.docs, r[5]); assert.equal(c.email, r[8]);
  }
});

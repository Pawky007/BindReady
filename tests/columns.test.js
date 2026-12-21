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

import test from "node:test";
import assert from "node:assert/strict";
import { headerMap, parseTable, searchTables, rangeStartRow } from "../public/js/parse.js";

const HEAD = ["NO", "PLAYER", "GOALS", "ASSISTS", "G:A", "GAMES", "G/A PER GAME", "HATTRICK", "MOTM"];

// A realistic tab: title row, main table, blank row, then a per 90 table with the same header.
const tab = [
  ["SEASON 4 STATS"],
  HEAD,
  [1, "Dani Olmo", 10, 5, 15, 10, 1.5, 1, 2],
  [2, "Pedri", 4, 6, 10, 9, 1.11, 0, 1],
  [3, "", "", "", "", "", "", "", ""],
  [],
  ["PER 90"],
  HEAD,
  [1, "Dani Olmo", 0.9, 0.5, 1.4, 1, 1.4, 0, 0],
];

test("header with NO / PLAYER / G/A PER GAME is recognised", () => {
  const m = headerMap(HEAD);
  assert.equal(m.name, 1);
  assert.equal(m.goals, 2);
  assert.equal(m.assists, 3);
  assert.equal(m.ga, 4);
  assert.equal(m.games, 5);
  assert.equal(m.gapg, 6);
  assert.equal(m.hat, 7);
  assert.equal(m.motm, 8);
});

test("a row of data is not mistaken for a header", () => {
  assert.equal(headerMap([1, "Dani Olmo", 10, 5, 15, 10, 1.5, 1, 2]), null);
});

test("first table only skips the per 90 table", () => {
  const { rows } = parseTable(tab, "Stats", 0, { firstOnly: true });
  assert.deepEqual(rows.map(r => r.name), ["Dani Olmo", "Pedri"]);
  assert.equal(rows[0].goals, 10);
  assert.equal(rows[0].rowNo, 3);
});

test("with the option off, both tables are read", () => {
  const { rows } = parseTable(tab, "Stats", 0, { firstOnly: false });
  assert.equal(rows.filter(r => r.name === "Dani Olmo").length, 2);
});

test("row numbers account for a range that starts lower", () => {
  const { rows } = parseTable(tab.slice(1), "Stats", 1);
  assert.equal(rows[0].rowNo, 3);
  assert.equal(rangeStartRow("A2:I40"), 1);
  assert.equal(rangeStartRow("A:I"), 0);
});

test("search totals across sheets and recomputes GA per game", () => {
  const sheet2 = [HEAD, [1, "Dani Olmo", 6, 4, 10, 8, 1.25, 0, 1]];
  const sources = [
    { label: "Season 4", status: "ok", tables: [{ tab: "Stats", rows: tab }] },
    { label: "Season 5", status: "ok", tables: [{ tab: "Stats", rows: sheet2 }] },
    { label: "Season 6", status: "ok", tables: [{ tab: "Stats", rows: [HEAD, [1, "Pedri", 1, 1, 2, 2, 1, 0, 0]] }] },
  ];
  const r = searchTables(sources, "olmo", { firstOnly: true });
  assert.equal(r.results.length, 2);
  assert.equal(r.sheetsHit, 2);
  assert.equal(r.total.goals, 16);
  assert.equal(r.total.assists, 9);
  assert.equal(r.total.ga, 25);
  assert.equal(r.total.games, 18);
  assert.ok(Math.abs(r.total.gaPerGame - 25 / 18) < 1e-9);
  assert.ok(r.notes.some(n => n.text.includes("Season 6") && n.text.includes("no row matched")));
});

test("accents and case are ignored, and a sheet without a header is reported", () => {
  const sources = [
    { label: "A", status: "ok", tables: [{ tab: "T", rows: [HEAD, [1, "Dani Ólmo", 1, 1, 2, 1, 2, 0, 0]] }] },
    { label: "B", status: "ok", tables: [{ tab: "T", rows: [["nothing", "here"]] }] },
  ];
  const r = searchTables(sources, "OLMO");
  assert.equal(r.results.length, 1);
  assert.ok(r.notes.some(n => n.bad && n.text.includes("“B”")));
});

test("two different names matching raises a warning", () => {
  const rows = [HEAD, [1, "Olmo", 1, 0, 1, 1, 1, 0, 0], [2, "Olmo Jr", 2, 0, 2, 1, 2, 0, 0]];
  const r = searchTables([{ label: "A", status: "ok", tables: [{ tab: "T", rows }] }], "olmo");
  assert.ok(r.notes[0].text.startsWith("More than one player name matched"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseMatches, prepare, table } from "../public/js/matches.js";
import { canon, setAlias } from "../public/js/clubs.js";
const src = { id: "s", title: "S", tab: "T" };
test("both layouts, City's view, metadata ignored", () => {
  const a = parseMatches([["GW", "OPPONENT", "RESULTS", "MAN OF THE MATCH"], ["1", "Arsenal", "3-1", "Haaland"], ["2", "Chelsea", "", ""]], src);
  const b = parseMatches([["Manchester City FC", "", "4-1", "Arsenal"], ["MOTM: Foden"], ["Saka 12'"], [], ["Liverpool", "2-0", "Man City"]], { ...src, id: "b" });
  const all = prepare([...a.out, ...b.out]);
  const t = Object.fromEntries(table(all, all.filter(m => m.use)).map(r => [r.club, [r.p, r.w, r.l, r.gd]]));
  assert.deepEqual(t, { "Arsenal FC": [2, 2, 0, 5], "Liverpool FC": [1, 0, 1, -2] });
  assert.equal(all.filter(m => m.note).length, 1);
  assert.equal(b.ignored.length, 2);
});

test("a range that starts below the header still reads", () => {
  const p = parseMatches([["1", "Arsenal", "", "3-1"], ["2", "Spurs", "", "0-0"]], { ...src, off: 29 });
  assert.deepEqual(p.out.map(m => [m.gw, m.opp, m.f, m.a, m.row]), [[1, "Arsenal", 3, 1, 30], [2, "Spurs", 0, 0, 31]]);
});

test("club spellings merge and an alias has one owner", () => {
  for (const [a, b] of [["man  utd.", "Manchester United"], ["Nott'm Forest", "Nottingham Forest"], ["Brighton Hove & Albion", "Brighton & Hove Albion"], ["SPURS", "Tottenham Hotspur"], ["Arsenal WB", "Arsenal FC"]]) assert.equal(canon(a), b);
  assert.ok(setAlias("Spurs", "Chelsea"));
  assert.equal(setAlias("Gunners", "Arsenal"), "");
  assert.equal(canon("gunners"), "Arsenal FC");
});

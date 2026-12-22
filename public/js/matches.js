// Match engine: finds fixtures in either sheet layout. f = Manchester City goals, a = opponent goals.
const CITY = /^(man(chester)?\.?\s*city|mcfc)(\s*f\.?c\.?)?$/i;
const SCORE = /^(\d{1,2})\s*[-–—]\s*(\d{1,2})(\s*\(.*\)|\s*aet)?$/i;
const GW = /^(gw|gp|md|no\.?|match( ?no\.?| number)?|game ?week)$/i;
export const key = s => String(s).toLowerCase().replace(/\b(a?fc|cf)\b/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const name = s => /\p{L}/u.test(s) && !SCORE.test(s);

export function parseMatches(rows, src) {
  const out = [], ignored = [];
  let cols = null, gwCol = -1, label = null;
  const text = rows.map(r => r.map(v => String(v ?? "").trim()));
  const head = text.some(r => r.some(v => /^(opponents?|opposition)$/i.test(v)));
  if (!head && !text.some(r => r.some(v => CITY.test(v)))) {
    const n = [];
    text.forEach(r => r.forEach((v, j) => SCORE.test(v) && (n[j] = (n[j] || 0) + 1)));
    const res = n.indexOf(Math.max(...n.filter(Boolean)));
    for (let j = res - 1; j >= 0; j--) {
      if (!text.some(r => name(r[j] || ""))) continue;
      cols = { o: j, r: res };
      for (let k = j - 1; k >= 0; k--) if (text.some(r => /^\d+$/.test(r[k] || ""))) gwCol = k;
      break;
    }
  }
  rows.forEach((raw, i) => {
    const c = raw.map(v => String(v ?? "").trim());
    if (!c.some(Boolean)) return;
    const g = c.findIndex(v => GW.test(v));
    const o = c.findIndex(v => /^(opponents?|opposition)$/i.test(v));
    const r = c.findIndex(v => /^(results?|score)$/i.test(v));
    if (g >= 0) gwCol = g;
    if (o >= 0 && r >= 0) { cols = { o, r }; return; }
    const tag = c.join(" ").match(/^(?:gw|md|match|game ?week)\s*(\d+)$/i);
    if (tag) { label = +tag[1]; return; }
    const city = c.findIndex(v => CITY.test(v));
    const s = c.findIndex(v => SCORE.test(v));
    let opp = "", score = null, flip = false;
    if (city >= 0) {
      // Team row: the other team is on the far side of the score from City.
      const side = s < 0 ? c.filter((v, j) => j !== city && name(v)) : (city < s ? c.slice(s + 1) : c.slice(0, s).reverse()).filter(name);
      opp = side.find(v => !CITY.test(v) && !/^(v|vs\.?)$/i.test(v)) || "";
      if (!opp && s < 0) return ignored.push({ row: i + 1 + (src.off || 0), tab: src.tab, text: c.filter(Boolean).join(" | ") });
      flip = s >= 0 && city > s;
      score = s >= 0 ? c[s].match(SCORE) : null;
    } else if (cols && c[cols.o] && name(c[cols.o])) {
      opp = c[cols.o];
      score = (c[cols.r] || "").match(SCORE);
      if (!score && !c[cols.r] && !(gwCol >= 0 && /\d/.test(c[gwCol] || ""))) opp = "";
    }
    if (!opp && !(cols && city < 0 && s === cols.r)) return ignored.push({ row: i + 1 + (src.off || 0), tab: src.tab, text: c.filter(Boolean).join(" | ") });
    const inline = c.map(v => v.match(/^(?:gw|md|match)\s*(\d+)$/i)).find(Boolean);
    const num = gwCol >= 0 && /^\d+$/.test(c[gwCol]) ? +c[gwCol] : inline ? +inline[1] : city >= 0 && /^\d+$/.test(c.find(Boolean)) ? +c.find(Boolean) : label;
    label = null;
    out.push({
      id: [src.id, src.tab, i + 1, c.join("|")].join("~"), sheet: src.id, where: `${src.title} / ${src.tab} row ${i + 1 + (src.off || 0)}`,
      row: i + 1 + (src.off || 0), gw: num, opp, f: score ? +score[flip ? 2 : 1] : null, a: score ? +score[flip ? 1 : 2] : null,
      note: !opp ? "No opponent name" : !score ? "Missing or invalid score" : "",
    });
  });
  return { out, ignored };
}

/** Applies your corrections, spelling aliases and duplicate detection. */
export function prepare(found, fixes = {}, aliases = "") {
  const alias = new Map(aliases.split("\n").map(l => l.split("=")).filter(p => p.length === 2).map(([a, b]) => [key(a), b.trim()]));
  const names = new Map(), seen = new Set();
  return found.map(m => {
    const x = { ...m, ...fixes[m.id] };
    const n = alias.get(key(x.opp)) || x.opp;
    if (!names.has(key(n))) names.set(key(n), n);
    x.opp = names.get(key(n)) || "";
    const d = x.gw == null ? null : [x.sheet, x.gw, key(x.opp), x.f, x.a].join("~");
    const dup = d && seen.has(d);
    if (d) seen.add(d);
    const ok = x.opp && !CITY.test(x.opp) && Number.isInteger(x.f) && Number.isInteger(x.a);
    x.note = !ok ? m.note || "Check opponent and score" : dup ? "Possible duplicate" : "";
    x.use = !!ok && (fixes[m.id]?.use ?? !dup);
    return x;
  });
}

export const pct = (w, p) => (p ? +((w / p) * 100).toFixed(1) : 0) + "%";
export const signed = n => (n > 0 ? "+" + n : String(n));
export function record(ms) {
  const t = { p: ms.length, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  for (const m of ms) { t[m.f > m.a ? "w" : m.f < m.a ? "l" : "d"]++; t.gf += m.f; t.ga += m.a; }
  return { ...t, win: t.p ? (t.w / t.p) * 100 : 0, gd: t.gf - t.ga };
}
export function table(all, inRange) {
  return [...new Set(all.filter(m => m.use).map(m => m.opp))].map(club => ({ club, ...record(inRange.filter(m => m.opp === club)) }));
}

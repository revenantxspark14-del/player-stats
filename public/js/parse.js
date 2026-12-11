// Pure parsing and search logic. No browser or network code in here, so it can be tested with `node --test`.

export const norm = s =>
  String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export const num = v => {
  const n = parseFloat(String(v == null ? "" : v).replace(/,/g, ""));
  return isFinite(n) ? n : 0;
};

/** A-Z order that also sorts numbers naturally ("Season 2" before "Season 10"). */
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export const RANGE_RE = /^([A-Za-z]{1,3})(\d*)(?::([A-Za-z]{1,3})(\d*))?$/;

/** Zero-based index of the first row of an A1 range such as "A5:I40" (0 when no row is given). */
export function rangeStartRow(range) {
  const m = String(range || "").replace(/\s/g, "").match(RANGE_RE);
  return m && m[2] ? +m[2] - 1 : 0;
}

/**
 * Finds the column positions for the header row:
 * NO | PLAYER | GOALS | ASSISTS | G:A | GAMES | G/A PER GAME | HATTRICK | MOTM
 * Returns null when the row is not a header (needs a name, goals and assists column).
 */
export function headerMap(row) {
  const m = {};
  row.forEach((c, i) => {
    const n = norm(c).replace(/[^a-z0-9: \/+]/g, "").trim();
    if (!n) return;
    if (/per game|\/ ?game|gapg/.test(n)) m.gapg = i;
    else if (n === "g:a" || n === "ga" || n === "g+a" || n === "g a") m.ga = i;
    else if (n === "name" || n === "player" || n === "players") m.name = i;
    else if (/^goals?$/.test(n)) m.goals = i;
    else if (/^assists?$/.test(n)) m.assists = i;
    else if (/^(games|apps|matches|gp|games played)$/.test(n)) m.games = i;
    else if (/hat/.test(n)) m.hat = i;
    else if (/motm|man of the match/.test(n)) m.motm = i;
  });
  return m.name != null && m.goals != null && m.assists != null ? m : null;
}

/**
 * Reads player rows from one tab.
 * off: how many rows the range skipped, so row numbers match the real sheet.
 * firstOnly: stop at the second header row, which keeps a second table (for example per 90 stats) out.
 */
export function parseTable(rows, tab, off = 0, { firstOnly = true } = {}) {
  const out = [];
  let map = null;
  let headerSeen = false;
  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri];
    if (!Array.isArray(row)) continue;
    const hm = headerMap(row);
    if (hm) {
      if (headerSeen && firstOnly) break;
      map = hm;
      headerSeen = true;
      continue;
    }
    if (!map) continue;
    const name = String(row[map.name] == null ? "" : row[map.name]).trim();
    if (!name) continue;
    const get = k => (map[k] == null ? null : row[map[k]]);
    out.push({
      tab,
      rowNo: ri + 1 + off,
      name,
      goals: num(get("goals")),
      assists: num(get("assists")),
      ga: map.ga == null ? null : num(get("ga")),
      games: num(get("games")),
      hat: num(get("hat")),
      motm: num(get("motm")),
    });
  }
  return { rows: out, headerSeen };
}

/**
 * sources: [{label, status: "ok"|..., msg, tables: [{tab, rows, off}]}]
 * Returns every matching row, totals, and notes that explain anything unusual.
 */
export function searchTables(sources, query, opts = {}) {
  const nq = norm(query);
  const results = [];
  const notes = [];
  const names = new Map();
  let sheetsOk = 0;
  let sheetsHit = 0;

  const ordered = [...sources].sort((a, b) => collator.compare(a.label, b.label));
  for (const s of ordered) {
    if (s.status !== "ok") continue;
    sheetsOk++;
    let hit = false;
    let anyHeader = false;
    for (const t of s.tables) {
      const parsed = parseTable(t.rows, t.tab, t.off || 0, opts);
      if (parsed.headerSeen) anyHeader = true;
      for (const r of parsed.rows) {
        if (!nq || !norm(r.name).includes(nq)) continue;
        hit = true;
        results.push({ ...r, sheet: s.label });
        names.set(r.name, (names.get(r.name) || 0) + 1);
      }
    }
    if (!anyHeader) notes.push({ bad: true, text: `“${s.label}”: no header row with Player, Goals and Assists was found. Nothing from this sheet was counted.` });
    else if (!hit) notes.push({ text: `“${s.label}”: no row matched “${query}”.` });
    else sheetsHit++;
  }

  const perTab = {};
  for (const r of results) perTab[`${r.sheet} › ${r.tab}`] = (perTab[`${r.sheet} › ${r.tab}`] || 0) + 1;
  for (const k of Object.keys(perTab)) {
    if (perTab[k] > 1) notes.push({ text: `“${k}”: ${perTab[k]} rows matched this name. All are listed and all are added to the total.` });
  }
  if (names.size > 1) notes.unshift({ text: `More than one player name matched: ${[...names.keys()].join(", ")}. Type a fuller name if these are different people.` });
  for (const s of ordered) if (s.status === "error") notes.push({ bad: true, text: `“${s.label}”: ${s.msg}` });

  return { results, notes, sheetsOk, sheetsHit, total: summarize(results) };
}

export function summarize(results) {
  const t = results.reduce(
    (a, r) => ({ goals: a.goals + r.goals, assists: a.assists + r.assists, games: a.games + r.games, hat: a.hat + r.hat, motm: a.motm + r.motm }),
    { goals: 0, assists: 0, games: 0, hat: 0, motm: 0 }
  );
  const ga = t.goals + t.assists;
  return { ...t, ga, gaPerGame: t.games ? ga / t.games : null };
}

/* ---------- awards ---------- */

/** "AWARDS (Carabao Cup)" -> "Carabao Cup", "AWARDS" -> "Main", "COMMUNITY SHIELD FINAL" stays as written. */
export function sectionName(title) {
  const t = String(title).trim();
  const m = t.match(/^awards?\s*[(\-:]\s*(.+?)\)?$/i);
  if (m) return m[1].trim();
  if (/^awards?$/i.test(t)) return "Main";
  return t;
}

/**
 * Reads an awards area (the columns to the right of the stats table, in any position).
 * A row with one filled cell starts a new block. A row with two or more is "AWARD  WINNER".
 * Blank rows are ignored, so several stacked blocks (League, Carabao Cup, FA Cup...) all work.
 */
export function parseAwards(rows, tab) {
  const out = [];
  let section = "Main";
  rows.forEach((row, ri) => {
    if (!Array.isArray(row)) return;
    const cells = row.map(c => String(c == null ? "" : c).trim()).filter(Boolean);
    if (!cells.length) return;
    if (cells.length === 1) {
      section = sectionName(cells[0]);
      return;
    }
    out.push({ tab, rowNo: ri + 1, section, award: cells[0], winner: cells.slice(1).join(", ") });
  });
  return out;
}

/** Every award whose winner matches the query, across all sheets, in A-Z sheet order. */
export function searchAwards(sources, query) {
  const nq = norm(query);
  const out = [];
  if (!nq) return out;
  const ordered = [...sources].sort((a, b) => collator.compare(a.label, b.label));
  for (const s of ordered) {
    if (s.status !== "ok") continue;
    for (const a of s.awards || []) {
      for (const item of parseAwards(a.rows, a.tab)) {
        if (norm(item.winner).includes(nq)) out.push({ ...item, sheet: s.label });
      }
    }
  }
  return out;
}

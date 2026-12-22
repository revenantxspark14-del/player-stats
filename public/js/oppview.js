import * as G from "./google.js";
import * as M from "./matches.js";

const root = document.getElementById("opp");
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let found = [], ignored = [], msg = "", sort = ["club", 1], pick = "", from = "", to = "", by = "gw", review = false;

function h(tag, attrs, ...kids) {
  const e = Object.assign(document.createElement(tag), attrs);
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
const grid = (head, rows) => h("div", { style: "overflow-x:auto" }, h("table", {}, h("tr", {}, head.map(x => h("th", {}, x))), rows.map(r => h("tr", {}, r.map(x => h("td", {}, x))))));
const button = (text, onclick, className = "") => h("button", { type: "button", textContent: text, onclick, className });

async function load() {
  const sheets = get("ps.selected", []);
  if (!sheets.length) return (msg = "Choose your match sheets on the Player stats tab first."), draw();
  try {
    if (!G.isSignedIn()) await G.signIn();
    msg = "Reading sheets…"; draw();
    const next = [], skipped = [], failed = [];
    for (const s of sheets) {
      try {
        const r = await G.readSheet(s.id, { range: "", tabs: [], awardsFrom: "" }, 0);
        for (const t of r.tables) {
          const p = M.parseMatches(t.rows, { id: s.id, title: r.title, tab: t.tab });
          next.push(...p.out); skipped.push(...p.ignored);
        }
      } catch (e) { failed.push(`${s.name}: ${e.message}`); }
    }
    found = next; ignored = skipped;
    msg = failed.length ? "Not included — " + failed.join("; ") : found.length ? "" : "No fixtures found in the selected sheets.";
  } catch (e) { msg = e.message; }
  draw();
}

function draw() {
  const all = M.prepare(found, get("ps.oppfix", {}), get("ps.alias", ""));
  const used = all.filter(m => m.use);
  const bad = (from && to && +from > +to) || [from, to].some(v => v && +v < 1);
  const ranged = from !== "" || to !== "";
  const inRange = bad ? [] : used.filter(m => !ranged || (m[by] != null && m[by] >= (+from || 1) && m[by] <= (+to || Infinity)));
  const input = (label, value, on) => h("div", { className: "field" }, h("label", {}, label), h("input", { type: "number", min: 1, value, onchange: e => { on(e.target.value); draw(); } }));
  const flagged = all.filter(m => m.note).length;
  root.replaceChildren(h("section", {},
    h("h2", {}, "Manchester City against every opponent"),
    h("div", { className: "row" }, button(found.length ? "Reload matches" : "Load matches", load, "primary"), found.length ? button(`Check fixtures (${used.length} used, ${flagged} flagged)`, () => { review = !review; draw(); }) : null),
    h("p", { className: "hint err", textContent: msg })));
  if (!found.length) return;

  if (review) {
    const save = (m, patch) => { const f = get("ps.oppfix", {}); f[m.id] = { ...f[m.id], ...patch }; set("ps.oppfix", f); draw(); };
    const edit = (m, k, numeric) => h("input", { type: numeric ? "number" : "text", value: m[k] ?? "", style: numeric ? "width:64px" : "", onchange: e => save(m, { [k]: numeric ? (e.target.value === "" ? null : +e.target.value) : e.target.value.trim() }) });
    root.append(h("section", {}, h("h3", {}, "Detected fixtures"),
      grid(["Use", "GW", "Opponent", "City", "Opp", "Source", "Review"], [...all].sort((a, b) => !!b.note - !!a.note).map(m =>
        [h("input", { type: "checkbox", checked: m.use, onchange: e => save(m, { use: e.target.checked }) }), edit(m, "gw", true), edit(m, "opp"), edit(m, "f", true), edit(m, "a", true), m.where, m.note])),
      h("p", {}, "Same club spelled two ways? One per line, like: Spurs = Tottenham"),
      h("textarea", { rows: 3, value: get("ps.alias", ""), onchange: e => { set("ps.alias", e.target.value); draw(); } }),
      h("details", {}, h("summary", {}, `Ignored rows (${ignored.length})`), ignored.map(r => h("p", { className: "hint" }, `${r.tab} row ${r.row}: ${r.text}`)))));
  }

  const rows = M.table(all, inRange).sort((a, b) => (sort[0] === "club" ? a.club.localeCompare(b.club) : a[sort[0]] - b[sort[0]]) * sort[1] || a.club.localeCompare(b.club));
  const head = [["CLUB", "club"], ["P", "p"], ["W", "w"], ["D", "d"], ["L", "l"], ["WIN %", "win"], ["GD", "gd"]];
  const cells = r => [r.club, r.p, r.w, r.d, r.l, M.pct(r.w, r.p), M.signed(r.gd)];
  const say = h("span", { className: "hint" });
  const copy = async () => {
    const data = [head.map(x => x[0]), ...rows.map(cells)];
    const esc = v => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const text = data.map(r => r.join("\t")).join("\n");
    const html = "<table>" + data.map(r => "<tr>" + r.map((v, i) => `<td${i === 6 ? ` data-sheets-value="${esc(JSON.stringify({ 1: 2, 2: String(v) }))}"` : ""}>${esc(v)}</td>`).join("") + "</tr>").join("") + "</table>";
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
      say.textContent = "Copied. Paste into Google Sheets.";
    } catch (e) { say.textContent = "Copy was blocked by the browser."; }
  };
  const noGw = used.filter(m => m.gw == null).length;
  root.append(h("section", {},
    h("div", { className: "row top-align" },
      h("div", { className: "field" }, h("label", {}, "Filter by"), h("select", { onchange: e => { by = e.target.value; from = to = ""; draw(); } }, [["gw", "GW / match number"], ["row", "Spreadsheet row"]].map(([v, t]) => h("option", { value: v, textContent: t, selected: by === v })))),
      input("From", from, v => (from = v)), input("To", to, v => (to = v)), button("All matches", () => { from = to = ""; draw(); })),
    h("p", { className: bad ? "hint err" : "hint" }, bad ? "Invalid range: use numbers from 1, with From no higher than To." : `Showing ${ranged ? `${by === "gw" ? "GW" : "row"} ${from || 1} to ${to || "end"}` : "all recorded matches"}: ${inRange.length} matches.` + (by === "gw" && noGw ? ` ${noGw} have no GW and are left out of GW ranges.` : "")),
    grid(head.map(([t, k]) => button(t + (sort[0] === k ? (sort[1] > 0 ? " ▲" : " ▼") : ""), () => { sort = [k, sort[0] === k ? -sort[1] : k === "club" ? 1 : -1]; draw(); })),
      rows.map(r => [button(r.club, () => { pick = r.club; draw(); }), ...cells(r).slice(1)])),
    h("div", { className: "row" }, button("Copy to Sheets", copy, "primary"), say)));

  if (!rows.some(r => r.club === pick)) return;
  const ms = inRange.filter(m => m.opp === pick).reverse();
  const t = M.record(ms);
  const line = m => `${m.gw == null ? "" : "GW " + m.gw + ": "}City ${m.f}-${m.a} ${m.opp} (${m.where})`;
  const top = [...ms].sort((a, b) => b.f + b.a - a.f - a.a)[0];
  root.append(h("section", {}, h("h3", {}, "Head to head: " + pick),
    h("p", {}, `Played ${t.p}, won ${t.w}, drawn ${t.d}, lost ${t.l}. Win ${M.pct(t.w, t.p)}. Goals ${t.gf} for, ${t.ga} against (${M.signed(t.gd)}).`),
    top ? h("p", {}, "Highest-scoring: " + line(top)) : null,
    h("h3", {}, "Match history, latest in the sheets first (top 5 are recent results)"),
    h("ol", {}, ms.map(m => h("li", {}, line(m))))));
}
draw();

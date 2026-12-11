import { searchTables, searchAwards, RANGE_RE, rangeStartRow, collator } from "./parse.js";
import * as G from "./google.js";

const $ = id => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) (k === "class" ? (e.className = attrs[k]) : e.setAttribute(k, attrs[k]));
  for (const c of kids) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const fmt = (n, d = 0) => (Math.round(n * 100) / 100).toFixed(d).replace(/\.00$/, "");
function store(op, k, v) {
  try {
    if (op === "get") return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch (e) {}
  return null;
}

/* ---------- state ---------- */
const selected = new Map(); // id -> {id, name}
const data = new Map(); // id -> {label, status, msg, tables}
const cfg = { range: "", tabs: [], firstOnly: true, awardsFrom: "J" };
let pickerToken = "";

function loadState() {
  try {
    (JSON.parse(store("get", "ps.selected") || "[]") || []).forEach(s => selected.set(s.id, s));
  } catch (e) {}
  try {
    const c = JSON.parse(store("get", "ps.cfg") || "{}");
    $("range").value = c.range || "";
    $("tabs").value = c.tabs || "";
    $("first").checked = c.firstOnly !== false;
    $("awards").value = c.awardsFrom !== undefined ? c.awardsFrom : "J";
  } catch (e) {}
  readCfg(false);
}
function saveSelected() {
  store("set", "ps.selected", JSON.stringify([...selected.values()]));
}

function readCfg(invalidate) {
  const r = $("range").value.trim().replace(/\s/g, "");
  const bad = r && !RANGE_RE.test(r);
  cfg.range = bad ? "" : r;
  cfg.tabs = $("tabs").value.split(",").map(s => s.trim()).filter(Boolean);
  cfg.firstOnly = $("first").checked;
  const af = $("awards").value.trim().toUpperCase();
  cfg.awardsFrom = /^[A-Z]{1,2}$/.test(af) ? af : "";
  $("rangeNote").textContent = bad ? "“" + r + "” isn't a valid range. Use a form like A1:I40 or A:I. Whole tabs are read until it is fixed." : "";
  store("set", "ps.cfg", JSON.stringify({ range: $("range").value, tabs: $("tabs").value, firstOnly: cfg.firstOnly, awardsFrom: $("awards").value }));
  if (invalidate) {
    data.clear();
    renderSelected();
  }
}

/* ---------- sign-in ---------- */
function renderAuth() {
  const on = G.isSignedIn();
  $("auth").textContent = on ? "Sign out" : "Sign in with Google";
  $("auth").className = on ? "" : "primary";
  $("who").textContent = on ? "Signed in. Read-only access." : "Not signed in.";
}
async function ensureSignedIn() {
  if (G.isSignedIn()) return true;
  try {
    await G.signIn();
    renderAuth();
    return true;
  } catch (e) {
    $("status").textContent = e.message;
    renderAuth();
    return false;
  }
}
$("auth").onclick = async () => {
  if (G.isSignedIn()) {
    G.signOut();
    renderAuth();
  } else await ensureSignedIn();
};

/* ---------- sheet picker ---------- */
let pickerQuery = "";
let nextPage = "";
let debounce = null;

function renderPickerRow(f) {
  const cb = h("input", { type: "checkbox", id: "pk-" + f.id });
  cb.checked = selected.has(f.id);
  cb.onchange = () => {
    if (cb.checked) selected.set(f.id, { id: f.id, name: f.name });
    else selected.delete(f.id);
    saveSelected();
    renderSelected();
  };
  const when = f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return h("li", null, cb, h("label", { for: "pk-" + f.id }, h("span", { class: "nm" }, f.name), h("span", { class: "sub" }, when)));
}
async function loadPicker(append) {
  const list = $("plist");
  if (!append) {
    list.replaceChildren(h("li", { class: "empty" }, "Loading your sheets…"));
    nextPage = "";
  }
  try {
    const res = await G.listSheets({ query: pickerQuery, pageToken: append ? nextPage : "" });
    if (!append) list.replaceChildren();
    res.files.forEach(f => list.append(renderPickerRow(f)));
    if (!res.files.length && !append) list.append(h("li", { class: "empty" }, "No sheets found."));
    nextPage = res.nextPageToken || "";
    $("more").hidden = !nextPage;
  } catch (e) {
    list.replaceChildren(h("li", { class: "empty err" }, e.message));
    $("more").hidden = true;
  }
}
$("choose").onclick = async () => {
  const open = $("picker").hidden;
  if (!open) {
    $("picker").hidden = true;
    return;
  }
  if (!(await ensureSignedIn())) return;
  $("picker").hidden = false;
  loadPicker(false);
};
$("done").onclick = () => ($("picker").hidden = true);
$("more").onclick = () => loadPicker(true);
$("pq").addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    pickerQuery = $("pq").value;
    loadPicker(false);
  }, 350);
});

function renderSelected() {
  const ul = $("sel");
  ul.replaceChildren();
  if (!selected.size) ul.append(h("li", { class: "empty" }, "No sheets chosen yet."));
  [...selected.values()].sort((a, b) => collator.compare(a.name, b.name)).forEach(s => {
    const d = data.get(s.id);
    const chip = !d ? h("span", { class: "chip" }, "Not read yet")
      : d.status === "ok" ? h("span", { class: "chip ok" }, d.tables.length + " tab" + (d.tables.length === 1 ? "" : "s") + " read")
      : d.status === "loading" ? h("span", { class: "chip" }, "Reading…")
      : h("span", { class: "chip err" }, d.msg);
    const x = h("button", { class: "x", type: "button", "aria-label": "Remove " + s.name }, "✕");
    x.onclick = () => {
      selected.delete(s.id);
      data.delete(s.id);
      saveSelected();
      renderSelected();
      const cb = document.getElementById("pk-" + s.id);
      if (cb) cb.checked = false;
    };
    ul.append(h("li", null, h("span", { class: "nm" }, s.name), chip, x));
  });
  $("count").textContent = selected.size ? selected.size + " selected" : "";
}

/* ---------- reading and searching ---------- */
async function loadOne(s) {
  data.set(s.id, { label: s.name, status: "loading", tables: [] });
  renderSelected();
  try {
    const r = await G.readSheet(s.id, cfg, rangeStartRow(cfg.range));
    data.set(s.id, { label: r.title, status: "ok", tables: r.tables, awards: r.awards });
    if (r.title !== s.name) {
      s.name = r.title;
      saveSelected();
    }
  } catch (e) {
    data.set(s.id, { label: s.name, status: "error", msg: e instanceof G.AuthError ? "Sign in again" : e.message, tables: [] });
    if (e instanceof G.AuthError) throw e;
  }
  renderSelected();
}
async function loadAll(force) {
  const todo = [...selected.values()].filter(s => force || !data.get(s.id) || data.get(s.id).status !== "ok");
  let i = 0;
  let authErr = null;
  const worker = async () => {
    while (i < todo.length && !authErr) {
      const s = todo[i++];
      try {
        await loadOne(s);
      } catch (e) {
        authErr = e;
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (authErr) $("status").textContent = "Your Google session ended. Press Search again to sign in.";
}

function renderAwards(out, awards, q, sheetsOk) {
  if (!cfg.awardsFrom || !sheetsOk) return;
  out.append(h("h2", { class: "awh" }, "Awards"));
  if (!awards.length) {
    out.append(h("p", { class: "empty" }, "No award matched “" + q + "”."));
    return;
  }
  const sheetCount = new Set(awards.map(a => a.sheet)).size;
  out.append(h("p", { class: "summary" }, awards.length + " award" + (awards.length === 1 ? "" : "s") + " in " + sheetCount + " sheet" + (sheetCount === 1 ? "" : "s")));
  const counts = new Map();
  awards.forEach(a => counts.set(a.award, (counts.get(a.award) || 0) + 1));
  const chips = h("div", { class: "chips" });
  [...counts].sort((a, b) => b[1] - a[1] || collator.compare(a[0], b[0])).forEach(([k, n]) => chips.append(h("span", { class: "chip ok" }, k + " ×" + n)));
  out.append(chips);
  const tbl = h("table", { class: "awt" }, h("thead", null, h("tr", null, ...["Sheet", "Competition", "Award", "Winner"].map(x => h("th", null, x)))));
  const body = h("tbody");
  awards.forEach(a =>
    body.append(h("tr", null, h("td", null, a.sheet, h("span", { class: "sub" }, a.tab + " · row " + a.rowNo)), h("td", null, a.section), h("td", null, a.award), h("td", null, a.winner)))
  );
  tbl.append(body);
  out.append(h("div", { class: "scroll" }, tbl));
}

function render(q) {
  const out = $("out");
  out.replaceChildren();
  const sources = [...selected.values()].map(s => ({ label: (data.get(s.id) || {}).label || s.name, ...(data.get(s.id) || { status: "idle", tables: [] }) }));
  const { results, notes, sheetsOk, sheetsHit, total } = searchTables(sources, q, { firstOnly: cfg.firstOnly });
  const awards = searchAwards(sources, q);

  if (!results.length) {
    out.append(h("p", { class: "empty" }, sheetsOk ? "No row matched “" + q + "” in " + sheetsOk + " sheet" + (sheetsOk === 1 ? "" : "s") + "." : "No sheet could be read."));
  } else {
    out.append(h("p", { class: "summary" }, "Found in " + sheetsHit + " of " + sheetsOk + " sheets · " + fmt(total.ga) + " goal involvements in " + fmt(total.games) + " games"));
    const heads = ["Sheet", "Player", "Goals", "Assists", "G:A", "Games", "GA / game", "Hattrick", "MOTM"];
    const tbl = h("table", null, h("thead", null, h("tr", null, ...heads.map(x => h("th", null, x)))));
    const body = h("tbody");
    results.forEach(r => {
      const sum = r.goals + r.assists;
      const gaCell = h("td", null, fmt(sum));
      if (r.ga != null && r.ga !== sum) gaCell.append(h("span", { class: "sub flag" }, "sheet says " + fmt(r.ga) + ", goals + assists is " + fmt(sum)));
      body.append(
        h("tr", null,
          h("td", null, r.sheet, h("span", { class: "sub" }, r.tab + " · row " + r.rowNo)),
          h("td", null, r.name),
          h("td", null, fmt(r.goals)), h("td", null, fmt(r.assists)), gaCell,
          h("td", null, fmt(r.games)),
          h("td", null, r.games ? fmt(sum / r.games, 2) : "–"),
          h("td", null, fmt(r.hat)), h("td", null, fmt(r.motm)))
      );
    });
    body.append(
      h("tr", { class: "total" }, h("td", null, "Total"), h("td", null, ""),
        h("td", null, fmt(total.goals)), h("td", null, fmt(total.assists)), h("td", null, fmt(total.ga)),
        h("td", null, fmt(total.games)), h("td", null, total.gaPerGame == null ? "–" : fmt(total.gaPerGame, 2)),
        h("td", null, fmt(total.hat)), h("td", null, fmt(total.motm)))
    );
    tbl.append(body);
    out.append(h("div", { class: "scroll" }, tbl));
    out.append(h("p", { class: "hint" }, "GA per game is worked out from the totals (goals + assists ÷ games), not averaged across sheets. A row is flagged if the sheet's own G:A disagrees with goals + assists."));
  }
  renderAwards(out, awards, q, sheetsOk);
  if (notes.length) {
    const box = h("div", { class: "notes" });
    notes.forEach(n => box.append(h("div", { class: "note" + (n.bad ? " bad" : "") }, n.text)));
    out.append(box);
  }
}

async function run(force) {
  const q = $("q").value.trim();
  $("status").textContent = "";
  if (!selected.size) return void $("out").replaceChildren(h("p", { class: "empty" }, "Choose at least one sheet first."));
  if (!q) return void $("out").replaceChildren(h("p", { class: "empty" }, "Type a player name."));
  if (!(await ensureSignedIn())) return;
  $("go").disabled = $("reload").disabled = true;
  try {
    await loadAll(force);
    render(q);
  } finally {
    $("go").disabled = $("reload").disabled = false;
  }
}

$("form").addEventListener("submit", e => {
  e.preventDefault();
  run(false);
});
$("reload").onclick = () => run(true);
["range", "tabs", "first", "awards"].forEach(id => $(id).addEventListener("change", () => readCfg(true)));

/* ---------- start ---------- */
loadState();
renderSelected();
renderAuth();
$("auth").disabled = true;
if (!G.isConfigured()) $("setup").hidden = false;
else G.whenGsiReady().then(() => ($("auth").disabled = false));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

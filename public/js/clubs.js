// The one place club names are matched. Every module that shows or counts a club uses canon().
const BUILT_IN = {
  "Arsenal FC": "Arsenal,Arsenal WB", "Aston Villa": "Villa", "AFC Bournemouth": "Bournemouth", "Brentford FC": "Brentford",
  "Brighton & Hove Albion": "Brighton,Brighton Hove & Albion", "Chelsea FC": "Chelsea", "Crystal Palace": "Palace",
  "Everton FC": "Everton", "Fulham FC": "Fulham", "Leeds United": "Leeds", "Leicester City": "Leicester",
  "Liverpool FC": "Liverpool", "Manchester City": "MCFC", "Manchester United": "", "Newcastle United": "Newcastle",
  "Nottingham Forest": "Forest", "Tottenham Hotspur": "Tottenham,Spurs", "West Ham United": "West Ham",
  "Wolverhampton Wanderers": "Wolves,Wolverhampton",
};
export const key = s => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ")
  .replace(/['’.]/g, "").split(/[^\p{L}\p{N}]+/u).filter(w => w && !/^(fc|afc|cf)$/.test(w))
  .map((w, i) => (w === "utd" ? "united" : w === "man" && !i ? "manchester" : w === "nottm" ? "nottingham" : w)).join(" ");

const base = new Map();
for (const [club, list] of Object.entries(BUILT_IN)) for (const a of [club, ...list.split(",").filter(Boolean)]) base.set(key(a), [a, club]);

let mine = {}; // key -> [alias, club]; an empty club switches off a built-in alias
try { mine = JSON.parse(localStorage.getItem("ps.clubs")) || {}; } catch (e) {}
const save = () => { try { localStorage.setItem("ps.clubs", JSON.stringify(mine)); } catch (e) {} };
const entry = k => mine[k] ?? base.get(k);

export const known = name => !!entry(key(name))?.[1];
export const canon = name => entry(key(name))?.[1] || String(name).trim().replace(/\s+/g, " ");
export const aliases = () => [...new Set([...base.keys(), ...Object.keys(mine)])].map(entry).filter(e => e[1]).sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
export const clubs = () => [...new Set(aliases().map(e => e[1]))];

export function removeAlias(alias) {
  const k = key(alias);
  if (base.has(k)) mine[k] = [alias, ""]; else delete mine[k];
  save();
}
/** Adds or edits an alias. Returns an error message, or "" when saved. */
export function setAlias(alias, club, old = "") {
  const k = key(alias), target = canon(club);
  if (!k || !key(target)) return "Enter both the alias and the club.";
  const owner = entry(k)?.[1];
  if (owner && owner !== target && k !== key(old)) return `“${alias}” already belongs to ${owner}. Edit or delete that alias first.`;
  if (old && key(old) !== k) removeAlias(old);
  mine[k] = [alias.trim(), target];
  if (!known(target)) mine[key(target)] = [target, target];
  save();
  return "";
}

// Google sign-in (Google Identity Services token flow) and read-only calls to the Drive and Sheets APIs.
import { CLIENT_ID } from "./config.js";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
].join(" ");

let token = null;
let expiresAt = 0;

export class AuthError extends Error {}

export const isConfigured = () => CLIENT_ID && !CLIENT_ID.startsWith("PASTE_");
export const isSignedIn = () => !!token && Date.now() < expiresAt;

export function whenGsiReady() {
  return new Promise(resolve => {
    const t = setInterval(() => {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        clearInterval(t);
        resolve();
      }
    }, 100);
  });
}

/** Must be called from a tap or click, otherwise the browser blocks the Google popup. */
export function signIn() {
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: r => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        token = r.access_token;
        expiresAt = Date.now() + (r.expires_in - 60) * 1000;
        resolve();
      },
      error_callback: e => reject(new Error(e && e.type === "popup_closed" ? "Sign-in was closed before it finished." : "Sign-in failed.")),
    });
    client.requestAccessToken({ prompt: isSignedIn() ? "" : "select_account" });
  });
}

export function signOut() {
  if (token && window.google) window.google.accounts.oauth2.revoke(token, () => {});
  token = null;
  expiresAt = 0;
}

async function api(url) {
  if (!isSignedIn()) throw new AuthError("Your Google session ended. Sign in again.");
  const res = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  if (res.status === 401) {
    token = null;
    throw new AuthError("Your Google session ended. Sign in again.");
  }
  if (!res.ok) {
    let msg = "Google returned an error (" + res.status + ").";
    try {
      const j = await res.json();
      if (j.error && j.error.message) msg = j.error.message;
    } catch (e) {}
    if (res.status === 403) msg = "Access denied. Check that the Sheets and Drive APIs are enabled and your account is a test user. (" + msg + ")";
    if (res.status === 404) msg = "Sheet not found, or this Google account can't open it.";
    throw new Error(msg);
  }
  return res.json();
}

/** One page of the user's spreadsheets, A-Z by name (numbers in natural order). */
export async function listSheets({ query = "", pageToken = "" } = {}) {
  let q = "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false";
  if (query.trim()) q += " and name contains '" + query.trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  const p = new URLSearchParams({
    q,
    orderBy: "name_natural",
    pageSize: "50",
    fields: "nextPageToken,files(id,name,modifiedTime)",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  if (pageToken) p.set("pageToken", pageToken);
  return api("https://www.googleapis.com/drive/v3/files?" + p);
}

/**
 * Reads every wanted tab of one spreadsheet in two requests.
 * cfg.range: optional A1 range such as "A1:I40", applied to every tab.
 * cfg.tabs: optional list of tab names to read. Empty means all tabs.
 * cfg.awardsFrom: first column of the awards area, such as "J". Empty turns awards off.
 */
export async function readSheet(id, cfg, startRow) {
  const meta = await api(
    "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(id) + "?fields=properties.title,sheets.properties.title"
  );
  const title = (meta.properties && meta.properties.title) || id;
  let tabs = (meta.sheets || []).map(s => s.properties.title);
  if (cfg.tabs && cfg.tabs.length) {
    const want = cfg.tabs.map(t => t.toLowerCase());
    tabs = tabs.filter(t => want.includes(t.toLowerCase()));
    if (!tabs.length) throw new Error("None of the tabs you listed exist in this sheet.");
  }
  const quote = t => "'" + t.replace(/'/g, "''") + "'";
  const ranges = tabs.map(t => (quote(t)));
  const base = "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(id) + "/values:batchGet?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE&";
  const data = await api(base + ranges.map(r => "ranges=" + encodeURIComponent(r)).join("&"));
  const vr = data.valueRanges || [];

  // Awards sit to the right of the stats table. They are read in a separate request, so a tab
  // with no columns that far right can never break the stats.
  let awards = [];
  if (cfg.awardsFrom) {
    try {
      const ar = tabs.map(t => quote(t) + "!" + cfg.awardsFrom + ":ZZ");
      const ad = await api(base + ar.map(r => "ranges=" + encodeURIComponent(r)).join("&"));
      const avr = ad.valueRanges || [];
      awards = tabs.map((tab, i) => ({ tab, rows: (avr[i] && avr[i].values) || [] }));
    } catch (e) {
      if (e instanceof AuthError) throw e;
    }
  }
  // A range only sets where reading starts. It always runs to the last row and column with data,
  // and a start beyond the data reads the whole tab.
  const first = String(cfg.range || "").match(/^[A-Za-z]+/);
  const col = first ? [...first[0].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : 0;
  const cut = rows => {
    const inside = startRow < rows.length && rows.slice(startRow).some(r => r.slice(col).some(Boolean));
    return inside ? { off: startRow, rows: rows.slice(startRow).map(r => r.slice(col)) } : { off: 0, rows };
  };
  return {
    title,
    tables: tabs.map((tab, i) => ({ tab, ...cut((vr[i] && vr[i].values) || []) })),
    awards,
  };
}

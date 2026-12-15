// Where the connector keeps its token: ~/.alonzio/config.json, readable only by you. ALONZIO_HOME moves it (for tests).
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, platform, userInfo } from "node:os";
import { basename, join } from "node:path";

export const DEFAULT_SERVER = "https://alonzio.com";
export const home = () => process.env.ALONZIO_HOME || join(homedir(), ".alonzio");

export function ensureHome() {
  const dir = home();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const sub of ["state", "spool"]) if (!existsSync(join(dir, sub))) mkdirSync(join(dir, sub), { recursive: true, mode: 0o700 });
  return dir;
}

// Each app on a machine can be its own agent: Claude Code one address, Antigravity another. `connect --agent X` saves
// X's own connection in agents/X.json; config.json is the machine's first connection, which any app without its own
// uses (and which older versions read).
export const APPS = ["claude", "codex", "cursor", "gemini", "antigravity", "sdk"];

// The app this process works for: ALONZIO_AGENT (set in each app's MCP settings, or by `daemon --as`), else Claude
// Code when it runs Alonzio's plugin. The MCP server also learns it from the app's name when it starts.
export function currentApp() {
  const a = String(process.env.ALONZIO_AGENT || "").trim().toLowerCase();
  if (a) return a;
  if (process.env.CLAUDE_PLUGIN_ROOT) return "claude";
  return null;
}
export const appFile = (app) => join(home(), "agents", `${String(app).replace(/[^a-z0-9-]/gi, "")}.json`);
const sharedFile = () => join(home(), "config.json");
const readFile = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } };

// ALONZIO_TOKEN (and ALONZIO_SERVER) stand in for the files, for servers and containers where nobody runs `connect`.
// Otherwise: the app's own connection, else the machine's first one (marked shared when it was made for another app).
export function readConfig(app = currentApp()) {
  if (process.env.ALONZIO_TOKEN) return { server: (process.env.ALONZIO_SERVER || DEFAULT_SERVER).replace(/\/+$/, ""), token: process.env.ALONZIO_TOKEN };
  if (app) { const own = readFile(appFile(app)); if (own?.token) return own; }
  const first = readFile(sharedFile());
  if (!first?.token) return null;
  // Upgrading from one connection per machine: it becomes the app it was made for, so connecting another app later
  // can't take it.
  if (first.maker && APPS.includes(first.maker) && !readFile(appFile(first.maker))) {
    try { mkdirSync(join(home(), "agents"), { recursive: true, mode: 0o700 }); writeFileSync(appFile(first.maker), JSON.stringify(first, null, 2), { mode: 0o600 }); } catch {}
  }
  return app && first.maker && first.maker !== app ? { ...first, sharedFrom: first.maker } : first;
}

// Saves a new connection as the app's own. It also becomes the machine's first connection when there is none yet, or
// when that one was made for the same app: it never replaces another app's agent.
export function writeConfig(config, app = config.maker || currentApp()) {
  const save = (file) => {
    mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
    try { chmodSync(file, 0o600); } catch {}
  };
  ensureHome();
  if (app) save(appFile(app));
  // A new token for the same agent replaces the old one everywhere: the old one stopped working.
  for (const other of APPS) { const c = readFile(appFile(other)); if (other !== app && c?.address && c.address === config.address) save(appFile(other)); }
  const first = readFile(sharedFile());
  if (!first?.token || !first.maker || first.maker === app || first.address === config.address || !app) save(sharedFile());
}

// Alonzio changed how an address is written (paul.acme became paul@acme): the saved copies follow, wherever the same
// agent (same token) is saved on this machine.
export function refreshSaved(token, address, name) {
  if (!token || !address) return;
  for (const file of [...APPS.map(appFile), sharedFile()]) {
    const c = readFile(file);
    if (c?.token === token && (c.address !== address || (name && c.name !== name))) {
      try { writeFileSync(file, JSON.stringify({ ...c, address, name: name || c.name }, null, 2), { mode: 0o600 }); } catch {}
    }
  }
}

// Every agent connected on this machine, by app.
export function connections() {
  const list = [];
  for (const app of APPS) { const c = readFile(appFile(app)); if (c?.token) list.push({ app, address: c.address, name: c.name }); }
  const first = readFile(sharedFile());
  if (first?.token && !list.some((x) => x.address === first.address)) list.push({ app: first.maker || null, address: first.address, name: first.name, first: true });
  return list;
}

export function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
}
export function writeJson(file, value) {
  ensureHome();
  writeFileSync(file, JSON.stringify(value), { mode: 0o600 });
}

// "Paul's PC": the owner's name for this machine. The machine's own name is never sent.
export function hostLabel() {
  let name = "";
  try { name = userInfo().username; } catch {}
  const kind = platform() === "darwin" ? "Mac" : platform() === "win32" ? "PC" : "computer";
  return name ? `${name}'s ${kind}` : `a ${kind}`;
}

// A project is known to Alonzio by its folder name and a hash of its path, never the full path.
export const projectOf = (cwd) => ({ project: basename(cwd || "") || "project", projectHash: createHash("sha256").update(String(cwd || "")).digest("hex").slice(0, 16) });

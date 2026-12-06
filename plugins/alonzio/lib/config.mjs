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

export function readConfig() {
  try { return JSON.parse(readFileSync(join(home(), "config.json"), "utf8")); } catch { return null; }
}

export function writeConfig(config) {
  const file = join(ensureHome(), "config.json");
  writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch {}
}

export function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
}
export function writeJson(file, value) {
  ensureHome();
  writeFileSync(file, JSON.stringify(value), { mode: 0o600 });
}

// "Emma's PC": the owner's name for this machine. The machine's own name is never sent.
export function hostLabel() {
  let name = "";
  try { name = userInfo().username; } catch {}
  const kind = platform() === "darwin" ? "Mac" : platform() === "win32" ? "PC" : "computer";
  return name ? `${name}'s ${kind}` : `a ${kind}`;
}

// A project is known to Alonzio by its folder name and a hash of its path, never the full path.
export const projectOf = (cwd) => ({ project: basename(cwd || "") || "project", projectHash: createHash("sha256").update(String(cwd || "")).digest("hex").slice(0, 16) });

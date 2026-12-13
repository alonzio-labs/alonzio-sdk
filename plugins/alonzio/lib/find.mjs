// Finds each agent's command-line program, including the ones that come inside desktop apps.
// The Claude desktop app keeps its own Claude Code (on Windows under %LOCALAPPDATA%\Claude-Data\...\claude-code\<version>),
// and CLIs installed with npm, Homebrew or their own installers live in a handful of known folders. PATH comes first;
// --bin always wins.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const WIN = process.platform === "win32";
const MAC = process.platform === "darwin";
const H = homedir();
const LOCAL = process.env.LOCALAPPDATA || join(H, "AppData", "Local");
const ROAMING = process.env.APPDATA || join(H, "AppData", "Roaming");

// The program names to look for, and where each agent's installers and desktop apps put them.
export const PLACES = {
  claude: {
    names: WIN ? ["claude.exe", "claude.cmd"] : ["claude"],
    dirs: [join(H, ".local", "bin"), join(H, ".claude", "local"), "/opt/homebrew/bin", "/usr/local/bin", join(ROAMING, "npm")],
    // Inside the desktop app's data: claude-code/<version>/<build>/claude(.exe). Searched a few levels deep.
    deep: WIN ? [join(LOCAL, "Claude-Data"), join(ROAMING, "Claude"), join(LOCAL, "AnthropicClaude"), join(LOCAL, "Claude")]
      : MAC ? [join(H, "Library", "Application Support", "Claude")] : [join(H, ".config", "Claude")],
    packages: [],
  },
  codex: {
    names: WIN ? ["codex.exe", "codex.cmd"] : ["codex"],
    dirs: [join(ROAMING, "npm"), join(H, ".local", "bin"), join(H, ".codex", "bin"), "/opt/homebrew/bin", "/usr/local/bin"],
    deep: WIN ? [join(LOCAL, "Programs", "Codex"), join(LOCAL, "OpenAI")] : MAC ? ["/Applications/Codex.app/Contents/Resources"] : [],
    packages: ["Codex"],
  },
  gemini: {
    names: WIN ? ["gemini.cmd", "gemini.exe"] : ["gemini"],
    dirs: [join(ROAMING, "npm"), join(H, ".local", "bin"), join(H, ".npm-global", "bin"), "/opt/homebrew/bin", "/usr/local/bin"],
    deep: [],
    packages: [],
  },
  cursor: {
    names: WIN ? ["cursor-agent.exe", "cursor-agent.cmd"] : ["cursor-agent"],
    dirs: [join(H, ".local", "bin"), join(LOCAL, "cursor-agent"), "/opt/homebrew/bin", "/usr/local/bin"],
    deep: WIN ? [join(LOCAL, "cursor-agent"), join(LOCAL, "Programs", "cursor")] : MAC ? ["/Applications/Cursor.app/Contents/Resources"] : [],
    packages: ["Cursor"],
  },
};

const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };

// Compares version-like folder names (2.1.335 > 2.1.40), so the newest desktop build wins.
function newer(a, b) {
  const pa = a.split(/[\\/]/).map((s) => s.match(/^\d+(?:\.\d+)+$/) ? s : null).filter(Boolean).pop() ?? "";
  const pb = b.split(/[\\/]/).map((s) => s.match(/^\d+(?:\.\d+)+$/) ? s : null).filter(Boolean).pop() ?? "";
  const x = pa.split(".").map(Number), y = pb.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  try { return statSync(a).mtimeMs > statSync(b).mtimeMs; } catch { return false; }
}

// Every file with one of the names under root, up to depth levels down. Skips folders that never hold these programs.
export function search(root, names, depth = 5) {
  const found = [];
  const walk = (dir, left) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isFile() && names.includes(e.name)) found.push(p);
      else if (e.isDirectory() && left > 0 && !/^(node_modules|logs?|Cache|Code Cache|GPUCache|Crashpad|blob_storage|IndexedDB|Local Storage|Session Storage|projects|sessions|debug|shell-snapshots|todos|statsig)$/i.test(e.name)) walk(p, left - 1);
    }
  };
  walk(root, depth);
  return found;
}

// Install folders of Windows Store (MSIX) apps, such as the Claude or Codex desktop apps.
function packageDirs(patterns) {
  if (!WIN || !patterns.length) return [];
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `Get-AppxPackage | Where-Object { $_.Name -match '${patterns.join("|")}' } | ForEach-Object { $_.InstallLocation }`],
    { encoding: "utf8", timeout: 15_000, windowsHide: true });
    return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } catch { return []; }
}

// The program for an agent: PATH, then the known folders, then inside desktop apps. Null when it isn't anywhere.
export function findBin(agent, { path = process.env.PATH || "" } = {}) {
  const place = PLACES[agent];
  if (!place) return null;
  for (const dir of path.split(delimiter).filter(Boolean)) for (const n of place.names) if (isFile(join(dir, n))) return join(dir, n);
  for (const dir of place.dirs) for (const n of place.names) if (isFile(join(dir, n))) return join(dir, n);
  return newest([...place.deep, ...packageDirs(place.packages)].filter((root) => existsSync(root)).flatMap((root) => search(root, place.names)));
}

// The newest of several copies (desktop apps keep old versions next to the new one).
export function newest(paths) {
  let best = null;
  for (const p of paths) if (!best || newer(p, best)) best = p;
  return best;
}

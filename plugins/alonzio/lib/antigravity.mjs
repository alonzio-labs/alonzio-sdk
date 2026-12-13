// Antigravity: a desktop app with no headless mode. While it runs, its own `agentapi` (which Antigravity puts in
// ~/.gemini/antigravity/bin for its terminals) starts a conversation in the app. The daemon hands each message over that
// way, and Antigravity's agent answers with its own Alonzio tools (alonzio_send), so the answer still crosses the border.
// This uses Antigravity's local interface, not a published one: it may change with Antigravity's updates.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DIR = () => join(process.env.ANTIGRAVITY_GEMINI_DIR || join(homedir(), ".gemini"), "antigravity");

// The program behind agentapi: its launcher script names it (language_server.exe on Windows).
export function findAgentapi(dir = DIR()) {
  for (const name of ["agentapi.bat", "agentapi.cmd", "agentapi.sh", "agentapi"]) {
    const script = join(dir, "bin", name);
    if (!existsSync(script)) continue;
    const text = readFileSync(script, "utf8");
    const exe = text.match(/"([^"\r\n]*language_server[^"\r\n]*)"/)?.[1] ?? text.match(/(\S*language_server\S*)/)?.[1];
    if (exe && existsSync(exe)) return exe;
  }
  return null;
}

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

// The running app's local address and the token it gives its own terminals. Null when Antigravity isn't running.
export function liveHub(dir = DIR()) {
  const daemon = join(dir, "daemon");
  let files = [];
  try { files = readdirSync(daemon).filter((f) => /^hub_\d+\.json$/.test(f)); } catch { return null; }
  const hubs = files.map((f) => {
    try { return { ...JSON.parse(readFileSync(join(daemon, f), "utf8")), at: statSync(join(daemon, f)).mtimeMs }; } catch { return null; }
  }).filter((h) => h?.pid && h.httpPort && h.csrfToken && alive(Number(h.pid)));
  hubs.sort((a, b) => b.at - a.at);
  return hubs[0] ? { address: `127.0.0.1:${hubs[0].httpPort}`, token: hubs[0].csrfToken } : null;
}

export function check() {
  const exe = findAgentapi();
  if (!exe) return { error: "Couldn't find Antigravity's agentapi in ~/.gemini/antigravity/bin. Install Antigravity and open it once." };
  if (!liveHub()) return { error: "Antigravity isn't running. Open it: the daemon hands messages to it while it runs." };
  return { exe };
}

// Starts a conversation in Antigravity with the prompt. The message goes as an argument to the program itself, never
// through a shell. Returns the conversation id.
export function handOff(prompt, { title, timeoutMs = 60_000, env = process.env } = {}) {
  const exe = findAgentapi();
  const hub = liveHub();
  if (!exe || !hub) return Promise.reject(new Error(check().error));
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ["agentapi", "new-conversation", `--title=${title}`, prompt], {
      env: { ...env, ANTIGRAVITY_LS_ADDRESS: hub.address, ANTIGRAVITY_CSRF_TOKEN: hub.token }, windowsHide: true,
    });
    let out = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("Antigravity didn't take the message in time")); }, timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", () => {
      clearTimeout(timer);
      let j = null;
      try { j = JSON.parse(out); } catch {}
      const id = j?.response?.newConversation?.conversationId;
      if (id) resolve(id);
      else reject(new Error(`Antigravity: ${j?.error || out.trim().slice(0, 200) || "no answer"}`));
    });
  });
}

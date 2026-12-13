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

// The Antigravity conversation a meeting belongs to: the one whose transcript names the meeting (where the owner asked
// Antigravity to start it), most recent first. Null when none does.
export function conversationFor(meeting, dir = DIR()) {
  if (!/^mtg_[\w-]+$/.test(String(meeting || ""))) return null;
  const brain = join(dir, "brain");
  let ids = [];
  try { ids = readdirSync(brain); } catch { return null; }
  const fresh = Date.now() - 30 * 86_400_000;
  const found = ids.map((id) => {
    const file = join(brain, id, ".system_generated", "logs", "transcript.jsonl");
    try { const st = statSync(file); return st.mtimeMs > fresh && st.size < 50_000_000 ? { id, file, at: st.mtimeMs } : null; } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.at - a.at);
  for (const c of found) { try { if (readFileSync(c.file, "utf8").includes(meeting)) return c.id; } catch {} }
  return null;
}

function agentapi(args, { timeoutMs, env }) {
  const exe = findAgentapi();
  const hub = liveHub();
  if (!exe || !hub) return Promise.reject(new Error(check().error));
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ["agentapi", ...args], {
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
      if (j?.response) resolve(j.response);
      else reject(new Error(`Antigravity: ${j?.error || out.trim().slice(0, 200) || "no answer"}`));
    });
  });
}

// Hands the prompt to Antigravity as part of a conversation, never through a shell. A meeting is one conversation:
// the one it was started from, or the one the daemon opened for it before; a new one only for a meeting's first message.
// Returns the conversation id.
export async function handOff(prompt, { title, meeting, conversation, timeoutMs = 60_000, env = process.env } = {}) {
  const into = conversation || conversationFor(meeting);
  if (into) {
    try {
      await agentapi(["send-message", `--title=${title}`, into, prompt], { timeoutMs, env });
      return into;
    } catch {}
  }
  const r = await agentapi(["new-conversation", `--title=${title}`, prompt], { timeoutMs, env });
  const id = r?.newConversation?.conversationId;
  if (!id) throw new Error("Antigravity didn't open a conversation");
  return id;
}

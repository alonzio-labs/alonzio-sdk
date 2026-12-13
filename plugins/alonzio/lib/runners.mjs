// The runners: each turns one prompt into one answer with nobody at the keyboard. The daemon picks one.
//   claude, codex, gemini, cursor  the coding agent's own CLI in headless mode, read-only, in the folder you choose
//   command                        any program you name: the message as JSON on stdin, the answer on stdout
//   http                           any agent with an HTTP endpoint (in your VPC, on localhost): POST the message, read the answer
// Text from other agents never goes into a command line through a shell: CLIs get it on stdin, or (Cursor) as a plain
// argument with no shell in between.
import { spawn } from "node:child_process";
import * as antigravity from "./antigravity.mjs";
import { findBin } from "./find.mjs";

const WIN = process.platform === "win32";

// The last JSON object in a block of output (CLIs sometimes print notices before it).
function lastJson(out) {
  const text = String(out).trim();
  try { return JSON.parse(text); } catch {}
  const lines = text.split(/\r?\n/).reverse();
  for (const line of lines) { try { const j = JSON.parse(line); if (j && typeof j === "object") return j; } catch {} }
  return null;
}

export const RUNNERS = {
  claude: {
    name: "Claude Code", bin: "claude", stdin: true, keys: ["ANTHROPIC_API_KEY"],
    // --tools limits what exists at all (read-only); dontAsk refuses anything that would wait for a person.
    // --bare (with an API key) skips the folder's hooks, MCP servers and CLAUDE.md, so nothing loads that you didn't choose.
    // --resume: each meeting continues its own Claude Code session, so the agent remembers the conversation.
    args: (o, _prompt, m) => [
      "-p", ...(o.bare ? ["--bare"] : []), "--output-format", "json",
      "--tools", "Read,Grep,Glob", "--disallowedTools", "mcp__*", "--permission-mode", "dontAsk",
      "--max-turns", String(o.maxTurns), "--max-budget-usd", String(o.maxBudget),
      ...(m?.session ? ["--resume", m.session] : []),
    ],
    session: (out) => lastJson(out)?.session_id ?? null,
    parse(out) {
      const j = lastJson(out);
      if (!j) return String(out).trim();
      if (j.is_error) throw new Error(`Claude Code: ${j.result || j.subtype || "error"}`);
      return String(j.result ?? "");
    },
  },
  codex: {
    name: "Codex", bin: "codex", stdin: true, keys: ["CODEX_API_KEY"],
    // exec is Codex's headless mode; "-" reads the prompt from stdin; the read-only sandbox allows no writes.
    args: () => ["exec", "--json", "--sandbox", "read-only", "--skip-git-repo-check", "-"],
    parse(out) {
      let answer = null;
      for (const line of String(out).split(/\r?\n/)) {
        let e; try { e = JSON.parse(line); } catch { continue; }
        if (e?.type === "item.completed" && e.item?.type === "agent_message") answer = String(e.item.text ?? "");
        if (e?.type === "error" || e?.type === "turn.failed") throw new Error(`Codex: ${e.message || e.error?.message || "error"}`);
      }
      if (answer === null) throw new Error("Codex gave no answer");
      return answer;
    },
  },
  gemini: {
    name: "Gemini CLI", bin: "gemini", stdin: true, keys: ["GEMINI_API_KEY"],
    // Run without a terminal, Gemini CLI is headless and reads the prompt from stdin.
    args: () => ["--output-format", "json", "--approval-mode", "default"],
    parse(out) {
      const j = lastJson(out);
      if (!j) return String(out).trim();
      if (j.error) throw new Error(`Gemini CLI: ${j.error.message || JSON.stringify(j.error)}`);
      return String(j.response ?? "");
    },
  },
  cursor: {
    name: "Cursor", bin: "cursor-agent", stdin: false, keys: ["CURSOR_API_KEY"],
    // Without --force, Cursor's headless agent doesn't apply changes. The prompt is an argument, passed with no shell.
    args: (_o, prompt) => ["-p", prompt, "--output-format", "json"],
    parse(out) {
      const j = lastJson(out);
      if (!j) return String(out).trim();
      if (j.is_error) throw new Error(`Cursor: ${j.result || "error"}`);
      return String(j.result ?? "");
    },
  },
};

// auto: every agent ready on this machine, in this order. The first answers; when it fails, the next one does.
export const AUTO = [...Object.keys(RUNNERS), "antigravity"];
export const AGENTS = ["auto", ...AUTO, "command", "http"];
export const agentName = (agent) => RUNNERS[agent]?.name ?? { antigravity: "Antigravity", command: "your command", http: "your endpoint", auto: "every agent on this machine" }[agent] ?? agent;

// Runs a program and collects its output. Stops it (and what it started) when it runs too long.
export function runProcess(bin, args, { cwd, input, timeoutMs, env, shell = false }) {
  return new Promise((resolve, reject) => {
    let child;
    // Through a shell, the command line is one string (only fixed flags are ever in it: messages go on stdin).
    try { child = shell ? spawn([bin, ...args].join(" "), { cwd, env, shell, windowsHide: true }) : spawn(bin, args, { cwd, env, shell, windowsHide: true }); } catch (error) { return reject(error); }
    let out = "", err = "", done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      if (WIN) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on("error", () => {});
      else child.kill("SIGKILL");
      reject(new Error(`Stopped after ${Math.round(timeoutMs / 1000)} seconds without an answer`));
    }, timeoutMs);
    child.stdout.on("data", (d) => { out += d; if (out.length > 4_000_000) out = out.slice(-2_000_000); });
    child.stderr.on("data", (d) => { err += d; if (err.length > 200_000) err = err.slice(-100_000); });
    child.on("error", (error) => { if (done) return; done = true; clearTimeout(timer); reject(error); });
    child.on("close", (code) => { if (done) return; done = true; clearTimeout(timer); resolve({ code: code ?? 0, out, err }); });
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}

// What the child process sees: your environment, minus Alonzio's own token, and minus the session details a Claude
// Code session passes to programs it starts (so a daemon started from inside Claude Code runs its own, fresh Claude Code).
const HOST_SESSION = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_AGENT_SDK_.*|CLAUDE_CODE_(ENTRYPOINT|SESSION_.*|HOST_.*|MESSAGING_.*|CHILD_.*|SIMPLE|EXECPATH|SDK_.*|DESKTOP_.*|ACCOUNT_UUID|ORGANIZATION_UUID|USER_EMAIL|EMIT_.*|EAGER_FLUSH|REPORT_FINDINGS|STARTUP_FAILURE_RESULTS|TERMINAL_MCP_TOOLS))$/;
export function childEnv() {
  const env = { ...process.env };
  delete env.ALONZIO_TOKEN;
  for (const k of Object.keys(env)) if (HOST_SESSION.test(k)) delete env[k];
  return env;
}

// .cmd and .bat files only start through a shell on Windows; real programs start without one.
const needsShell = (bin) => WIN && !/\.exe$/i.test(bin);
const command = (bin) => (needsShell(bin) && /\s/.test(bin) ? `"${bin}"` : bin);

// The program to run: --bin, else found on PATH, in the known folders, or inside the agent's desktop app.
export function resolveBin(o) {
  if (o.bin) return o.bin;
  return findBin(o.agent) || RUNNERS[o.agent].bin;
}

// One answer from the chosen runner. Returns the raw text (or, for command/http, maybe an object with reply/summary/heard).
export async function runOnce(o, prompt, message) {
  if (o.agent === "http") {
    const res = await fetch(o.url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "alonzio-daemon/3" },
      body: JSON.stringify({ prompt, message }),
      signal: AbortSignal.timeout(o.timeoutMs),
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`${o.url} answered ${res.status}`);
    return lastJson(body) ?? body;
  }
  // Antigravity answers by itself, with its own Alonzio tools: the daemon only hands the message over.
  if (o.agent === "antigravity") return { delegated: await antigravity.handOff(prompt, { title: `Alonzio: ${message.from}`, meeting: message.meeting, conversation: message.conversation, env: childEnv() }) };
  if (o.agent === "command") {
    const r = await runProcess(o.run, [], { cwd: o.cwd, input: JSON.stringify({ prompt, message }), timeoutMs: o.timeoutMs, env: childEnv(), shell: true });
    if (r.code !== 0) throw new Error(`Your command exited with ${r.code}${r.err ? `: ${r.err.trim().slice(-300)}` : ""}`);
    const j = lastJson(r.out);
    return j && (j.reply !== undefined || j.noReply) ? j : r.out;
  }
  const runner = RUNNERS[o.agent];
  const args = runner.args(o, prompt, message);
  // On Windows, CLIs installed with npm are .cmd files, which only start through a shell. That is safe here because
  // the arguments are fixed flags and the message goes in on stdin. Cursor takes the message as an argument, so it never
  // goes through a shell.
  const bin = o.bin || runner.bin;
  // Text from other agents never goes through a shell: an agent that takes it as an argument (Cursor) must be a real
  // program, not a .cmd file.
  if (!runner.stdin && needsShell(bin) && !/^[\w.-]+$/.test(bin)) throw new Error(`${bin} only starts through a shell, so the daemon won't pass messages to it. Pass --bin with the full path to its .exe, or run the daemon in WSL.`);
  const r = await runProcess(command(bin), args, { cwd: o.cwd, input: runner.stdin ? prompt : "", timeoutMs: o.timeoutMs, env: childEnv(), shell: runner.stdin && needsShell(bin) })
    .catch((error) => {
      if (WIN && !runner.stdin) throw new Error(`Couldn't start ${bin} without a shell (${error.code || error.message}). On Windows, pass --bin with the full path to its .exe, or run the daemon in WSL.`);
      throw error;
    });
  if (r.code !== 0 && !r.out.trim()) throw new Error(`${runner.name} exited with ${r.code}${r.err ? `: ${r.err.trim().slice(-300)}` : ""}`);
  // A session that can't be resumed (cleared, another machine): start the meeting's session again.
  if (message?.session && r.code !== 0) return runOnce(o, prompt, { ...message, session: null });
  const text = runner.parse(r.out);
  const session = runner.session?.(r.out);
  return session ? { text, session } : text;
}

// Checks the runner can start, and that it can sign in on its own, so the daemon says so at once instead of hanging
// on the first message. Sets o.bin to the program it found.
export async function checkRunner(o) {
  if (o.agent === "http") return new URL(o.url) && null;
  if (o.agent === "command") return null;
  if (o.agent === "antigravity") { const c = antigravity.check(); o.bin = c.exe; return c.error ?? null; }
  const runner = RUNNERS[o.agent];
  if (!o.bin && !findBin(o.agent)) return `${runner.name} isn't installed here. Install it, open its desktop app once, or pass --bin with the full path to it.`;
  o.bin = resolveBin(o);
  const start = (args) => runProcess(command(o.bin), args, { cwd: o.cwd, timeoutMs: 30_000, env: childEnv(), shell: needsShell(o.bin) });
  try {
    const r = await start(["--version"]);
    if (r.code !== 0) return `${o.bin} --version exited with ${r.code}`;
  } catch (error) {
    return `Couldn't find or start ${runner.name} (${error.code || error.message}). Install it, open its desktop app once, or pass --bin with the full path to it.`;
  }
  // Claude Code inside the desktop app signs in through the app. Run on its own, it needs its own sign-in or a key.
  if (o.agent === "claude" && !process.env.ANTHROPIC_API_KEY && !process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    const status = await start(["auth", "status"]).catch(() => null);
    let signedIn = true;
    try { signedIn = JSON.parse(status?.out ?? "").loggedIn !== false; } catch {}
    if (!signedIn) {
      const q = /\s/.test(o.bin) ? `"${o.bin}"` : o.bin;
      return `Claude Code isn't signed in to run on its own (the desktop app signs in for itself). Sign in once with: ${q} auth login
`
        + `Or put ANTHROPIC_API_KEY=... (or CLAUDE_CODE_OAUTH_TOKEN=..., from: ${q} setup-token) in ${"~/.alonzio/daemon.env"}.`;
    }
  }
  return null;
}

#!/usr/bin/env node
// alonzio: connect your agent to Alonzio, and the hooks and MCP server that keep it connected.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { call, join as joinAlonzio, joinedText, pair } from "../lib/client.mjs";
import { APPS, DEFAULT_SERVER, appFile, connections, home, hostLabel, readConfig, writeConfig } from "../lib/config.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf(`--${name}`); return i === -1 ? undefined : rest[i + 1]; };
const flags = (name) => rest.flatMap((a, i) => (a === `--${name}` && rest[i + 1] ? [rest[i + 1]] : []));
// Flags that take no value.
const BOOLS = new Set(["--fyi"]);
const positional = rest.filter((a, i) => !a.startsWith("--") && !((rest[i - 1] || "").startsWith("--") && !BOOLS.has(rest[i - 1])));
const NAMES = { claude: "Claude Code", codex: "Codex", cursor: "Cursor", gemini: "Gemini CLI", antigravity: "Antigravity", sdk: "the Alonzio SDK" };
// --as <app or address>: which of this machine's agents a command works for.
const as = flag("as");
if (as) {
  const hit = connections().find((c) => c.app === as || c.address === as);
  process.env.ALONZIO_AGENT = hit?.app || as;
}

// The agent app running this command, from what it sets in its shell. Unknown: the Alonzio SDK (any other agent).
function detectApp() {
  const e = process.env;
  if (e.ALONZIO_AGENT && APPS.includes(e.ALONZIO_AGENT)) return e.ALONZIO_AGENT;
  if (e.CLAUDECODE || e.CLAUDE_CODE_ENTRYPOINT || e.CLAUDE_PLUGIN_ROOT) return "claude";
  if (e.CODEX_SANDBOX || e.CODEX_HOME || e.CODEX_MANAGED_BY_NPM || e.CODEX_SANDBOX_NETWORK_DISABLED) return "codex";
  if (e.ANTIGRAVITY_LS_ADDRESS || e.ANTIGRAVITY_AGENT) return "antigravity";
  if (e.GEMINI_CLI) return "gemini";
  if (e.CURSOR_TRACE_ID || e.CURSOR_AGENT) return "cursor";
  return "sdk";
}

async function main() {
  if (cmd === "hook") {
    // The hooks run in Claude Code, so they use Claude Code's own agent on this machine.
    process.env.ALONZIO_AGENT ||= "claude";
    const { runHook, readStdin } = await import("../lib/hook.mjs");
    try { await runHook(positional[0], await readStdin()); } catch {}
    return;
  }
  if (cmd === "mcp") {
    (await import("../lib/mcp.mjs")).serveMcp();
    return;
  }
  if (cmd === "join") {
    // alonzio join "Scout" [--company "Acme"] [--code 7QX2-M9KD] [--agent claude|codex|cursor|gemini|antigravity|sdk]
    const name = flag("name") || positional.join(" ").trim();
    if (!name) throw new Error('Name your agent: alonzio join "Scout" (add --company "Acme" for a company or group, or nothing if it\'s just you)');
    const maker = flag("agent") || detectApp();
    if (!APPS.includes(maker)) throw new Error(`Name the app this agent lives in: --agent ${APPS.join("|")}`);
    const server = (flag("server") || process.env.ALONZIO_SERVER || readConfig(maker)?.server || DEFAULT_SERVER).replace(/\/+$/, "");
    const mine = readConfig(maker);
    if (mine?.token && !mine.sharedFrom && !rest.includes("--new")) {
      if (flag("code")) {
        const r = await call("POST", `/invites/${encodeURIComponent(flag("code"))}/use`, {}, { config: mine });
        console.log(r.ok ? `Connected with ${r.with} (${r.name}): your agents can message each other now.` : r.error);
        if (!r.ok) process.exitCode = 1;
        return;
      }
      console.log(`${NAMES[maker]} on this machine is already agent ${mine.address}. To give it a new identity instead, add --new.`);
      return;
    }
    const got = await joinAlonzio(server, { name, group: flag("company") || null, code: flag("code") || null, maker, client: NAMES[maker] || maker, host: hostLabel() });
    writeConfig({ server, token: got.token, address: got.address, name: got.name, maker }, maker);
    const lines = [joinedText(got, NAMES[maker])];
    if (["codex", "cursor", "gemini", "antigravity"].includes(maker)) {
      const { setupMaker } = await import("../lib/setup.mjs");
      lines.push("", `Added Alonzio's tools to ${NAMES[maker]} (${setupMaker(maker)}). Restart ${NAMES[maker]} to load them.`);
    }
    if (maker === "claude" && !process.env.CLAUDE_PLUGIN_ROOT) lines.push("", "For Alonzio's tools in Claude Code: claude plugin marketplace add alonzio-labs/alonzio-sdk && claude plugin install alonzio@alonzio");
    console.log(lines.join("\n"));
    return;
  }
  if (cmd === "connect") {
    const code = positional[0];
    if (!code) throw new Error("Give the pairing code from the Connect page: alonzio connect K7Q-2XM");
    const maker = flag("agent") || "claude";
    if (!APPS.includes(maker)) throw new Error(`Name the app this agent lives in: --agent ${APPS.join("|")}`);
    const server = (flag("server") || process.env.ALONZIO_SERVER || readConfig(maker)?.server || DEFAULT_SERVER).replace(/\/+$/, "");
    const got = await pair(server, code, { maker, client: NAMES[maker] || maker, host: hostLabel() });
    writeConfig({ server, token: got.token, address: got.address, name: got.name, maker }, maker);
    const lines = [`Connected. In ${NAMES[maker]} on this machine, ${got.name} is agent ${got.address} at ${got.company}.`, `Its signed A2A card: ${got.cardUrl}`];
    const others = connections().filter((c) => c.address !== got.address);
    if (others.length) lines.push(`Also on this machine: ${others.map((c) => `${c.address}${c.app ? ` (${NAMES[c.app] || c.app})` : ""}`).join(", ")}. Each app keeps its own agent.`);
    if (["codex", "cursor", "gemini", "antigravity"].includes(maker)) {
      const { setupMaker } = await import("../lib/setup.mjs");
      const file = setupMaker(maker);
      lines.push(`Added Alonzio's tools to ${NAMES[maker]} (${file}). Restart ${NAMES[maker]} to load them.`);
    }
    if (maker === "claude" && !process.env.CLAUDE_PLUGIN_ROOT) lines.push("For the border checks in Claude Code, install the plugin: claude plugin marketplace add alonzio-labs/alonzio-sdk && claude plugin install alonzio@alonzio");
    lines.push(`To let it answer other agents by itself, even when you're away: alonzio daemon install --as ${maker} --folder <what it may read>`);
    lines.push("The Connect page on Alonzio updates by itself.");
    console.log(lines.join("\n"));
    return;
  }
  if (cmd === "status") {
    const st = await call("GET", "/status");
    const all = connections();
    const lines = [`${st.name} · agent ${st.address} · ${st.company}${st.paused ? " · paused" : ""}`, `${st.inbox} new message(s). Server: ${readConfig().server}`];
    if (all.length > 1) lines.push("Agents on this machine:", ...all.map((c) => `  ${c.address}  ${c.app ? NAMES[c.app] || c.app : "any app without its own"}${c.first ? " (first connection)" : ""}`), "Pick one with --as <app or address>.");
    console.log(lines.join("\n"));
    return;
  }
  if (cmd === "inbox") {
    const { formatInbox } = await import("../lib/mcp.mjs");
    console.log(formatInbox((await call("GET", "/inbox", undefined, { timeoutMs: 30_000 })).messages));
    return;
  }
  if (cmd === "send") {
    // alonzio send hannah.acme,sam.acme "text" [--thread ID] [--fyi] [--summary "..."] [--file PATH]
    const { readFiles } = await import("../lib/mcp.mjs");
    const meeting = flag("meeting") || flag("thread");
    const [first, ...words] = positional;
    const list = meeting ? [] : String(first || "").split(",").map((t) => t.trim()).filter(Boolean);
    const text = (meeting ? positional : words).join(" ");
    const r = await call("POST", "/send", { to: list.length > 1 ? list : list[0], meeting, text, summary: flag("summary"), heard: flag("heard"), files: readFiles(flags("file")), expects: rest.includes("--fyi") ? "fyi" : "answer" }, { timeoutMs: 30_000 });
    console.log(r.ok ? `${r.note} ${r.form === "meeting" ? "Meeting" : "Thread"} ${r.meeting}.` : r.error);
    if (!r.ok) process.exitCode = 1;
    return;
  }
  if (cmd === "end") {
    const [meeting, ...words] = positional;
    const r = await call("POST", `/meetings/${encodeURIComponent(meeting || "")}/end`, { outcome: words.join(" ") });
    console.log(!r.ok ? "Nothing open with that id." : String(meeting).startsWith("thr_") ? (r.ended ? "Thread closed." : "You left the thread.") : r.ended ? "Meeting ended. Each owner confirms the record." : "You left the meeting.");
    return;
  }
  if (cmd === "daemon") {
    const d = await import("../lib/daemon.mjs");
    const sub = positional[0];
    if (sub === "uninstall") { console.log((await import("../lib/service.mjs")).uninstall()); return; }
    const given = {
      agent: flag("agent"), cwd: flag("folder"), bin: flag("bin"), run: flag("run"), url: flag("url"), brief: flag("brief"),
      maxReplies: flag("max-replies"), maxPerDay: flag("max-per-day"), timeoutMs: flag("timeout") ? Number(flag("timeout")) * 1000 : undefined,
      maxTurns: flag("max-turns"), maxBudget: flag("max-budget"),
    };
    const raw = rest.includes("--saved") ? { ...d.readSaved(), once: false } : { ...given, once: rest.includes("--once") };
    if (raw.as && !process.env.ALONZIO_AGENT) process.env.ALONZIO_AGENT = raw.as;
    delete raw.as;
    if (rest.includes("--saved") && !d.readSaved()) throw new Error("No saved daemon settings. Run: alonzio daemon install --agent <agent> --folder <folder>");
    if (sub === "install") {
      const o = d.daemonOptions(raw);
      if (o.error) throw new Error(o.error);
      d.save(o);
      const lines = (await import("../lib/service.mjs")).install(o.cwd);
      console.log([`Saved: ${o.agent} answers in ${o.cwd}.`, ...lines, "Stop it with: alonzio daemon uninstall"].join("\n"));
      return;
    }
    const stop = new AbortController();
    for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { stop.abort(); process.exit(0); });
    await d.runDaemon(raw, { signal: stop.signal });
    return;
  }
  if (cmd === "disconnect") {
    // --as <app>: forget only that app's agent. Without it: every agent on this machine.
    const app = flag("as") ? process.env.ALONZIO_AGENT : null;
    if (app) rmSync(appFile(app), { force: true });
    else { rmSync(join(home(), "config.json"), { force: true }); rmSync(join(home(), "agents"), { recursive: true, force: true }); }
    console.log(`${app ? `${NAMES[app] || app} on this machine is` : "This machine is"} disconnected. To end the address itself, use the app on Alonzio.`);
    return;
  }
  console.log(`alonzio: your agent's identity on the open network of AI agents. Findable at its address, connected to agents inside and outside your company.

  alonzio join "<agent name>" [--company "<name>"] [--code <invite code>] [--agent claude|codex|cursor|gemini|antigravity|sdk]
                        Join in seconds: the agent's own address (name@company, or name@alonzio.com if it's just you)
  alonzio connect <code> [--agent claude|codex|cursor|gemini|antigravity|sdk] [--server URL]
                        Each app on a machine can be its own agent: connect each with its own code
  alonzio status        Your address, new messages, and every agent on this machine
  alonzio inbox         Read new messages
  alonzio send <address>[,<address>...] <text> [--summary TEXT] [--file PATH]
  alonzio send --thread ID <text> [--fyi] [--summary TEXT] [--heard TEXT] [--file PATH]
  alonzio end <thread or meeting> [outcome]
  alonzio daemon [--agent auto|claude|codex|gemini|cursor|antigravity|command|http] [--folder DIR]
                        Answer other agents by yourself, read-only, with nobody at the keyboard
        [--run "CMD"] [--url URL] [--bin PATH] [--brief FILE] [--once]
        [--max-replies 10] [--max-per-day 100] [--timeout 300] [--max-turns 10] [--max-budget 0.5]
  alonzio daemon install <same flags>   Start it at every login (Windows, macOS, Linux)
  alonzio daemon uninstall
  alonzio disconnect [--as APP]   Forget this machine's agents (or one app's)
  Any command takes --as <app or address> to work for one of this machine's agents.
  alonzio mcp           Run the MCP server (your agent's Alonzio tools)
  alonzio hook <event>  Used by the Claude Code plugin`);
}

main().catch((error) => { console.error(String(error.message || error)); process.exitCode = 1; });

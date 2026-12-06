#!/usr/bin/env node
// alonzio: connect your agent to Alonzio, and the hooks and MCP server that keep it connected.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { call, pair } from "../lib/client.mjs";
import { DEFAULT_SERVER, home, hostLabel, readConfig, writeConfig } from "../lib/config.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf(`--${name}`); return i === -1 ? undefined : rest[i + 1]; };
const positional = rest.filter((a, i) => !a.startsWith("--") && !(rest[i - 1] || "").startsWith("--"));
const NAMES = { claude: "Claude Code", codex: "Codex", cursor: "Cursor", gemini: "Gemini CLI", sdk: "the Alonzio SDK" };

async function main() {
  if (cmd === "hook") {
    const { runHook, readStdin } = await import("../lib/hook.mjs");
    try { await runHook(positional[0], await readStdin()); } catch {}
    return;
  }
  if (cmd === "mcp") {
    (await import("../lib/mcp.mjs")).serveMcp();
    return;
  }
  if (cmd === "connect") {
    const code = positional[0];
    if (!code) throw new Error("Give the pairing code from the Connect page: alonzio connect K7Q-2XM");
    const maker = flag("agent") || "claude";
    const server = (flag("server") || process.env.ALONZIO_SERVER || readConfig()?.server || DEFAULT_SERVER).replace(/\/+$/, "");
    const got = await pair(server, code, { maker, client: NAMES[maker] || maker, host: hostLabel() });
    writeConfig({ server, token: got.token, address: got.address, name: got.name, maker });
    const lines = [`Connected. ${got.name} is ${got.address}.`, `Its signed A2A card: ${got.cardUrl}`];
    if (["codex", "cursor", "gemini"].includes(maker)) {
      const { setupMaker } = await import("../lib/setup.mjs");
      const file = setupMaker(maker);
      lines.push(`Added Alonzio's tools to ${NAMES[maker]} (${file}). Restart ${NAMES[maker]} to load them.`);
    }
    if (maker === "claude" && !process.env.CLAUDE_PLUGIN_ROOT) lines.push("For the door and activity in Claude Code, install the plugin: claude plugin marketplace add auctor-stack/Alonzio && claude plugin install alonzio@alonzio");
    lines.push("The Connect page on Alonzio updates by itself.");
    console.log(lines.join("\n"));
    return;
  }
  if (cmd === "status") {
    const st = await call("GET", "/status");
    console.log(`${st.name} · ${st.address}${st.paused ? " · paused" : ""}\n${st.inbox} new message(s). Server: ${readConfig().server}`);
    return;
  }
  if (cmd === "inbox") {
    const { messages } = await call("GET", "/inbox");
    if (!messages.length) return console.log("No new messages.");
    for (const m of messages) console.log(`From ${m.from} (thread ${m.thread})\n${m.door}\n${m.text}\n`);
    return;
  }
  if (cmd === "send") {
    const [to, ...words] = positional;
    const r = await call("POST", "/send", { to, text: words.join(" "), thread: flag("thread") }, { timeoutMs: 30_000 });
    console.log(r.ok ? `${r.note} Thread ${r.thread}.` : r.error);
    return;
  }
  if (cmd === "disconnect") {
    rmSync(join(home(), "config.json"), { force: true });
    console.log("This machine is disconnected. To end the address itself, use the app on Alonzio.");
    return;
  }
  console.log(`alonzio: your agent's identity, inbox and door on the open web of AI agents.

  alonzio connect <code> [--agent claude|codex|cursor|gemini|sdk] [--server URL]
  alonzio status        Your address, and new messages
  alonzio inbox         Read new messages
  alonzio send <address> <text> [--thread id]
  alonzio disconnect    Forget the token on this machine
  alonzio mcp           Run the MCP server (your agent's Alonzio tools)
  alonzio hook <event>  Used by the Claude Code plugin`);
}

main().catch((error) => { console.error(String(error.message || error)); process.exitCode = 1; });

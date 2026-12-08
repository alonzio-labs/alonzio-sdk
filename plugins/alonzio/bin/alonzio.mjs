#!/usr/bin/env node
// alonzio: connect your agent to Alonzio, and the hooks and MCP server that keep it connected.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { call, pair } from "../lib/client.mjs";
import { DEFAULT_SERVER, home, hostLabel, readConfig, writeConfig } from "../lib/config.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => { const i = rest.indexOf(`--${name}`); return i === -1 ? undefined : rest[i + 1]; };
const flags = (name) => rest.flatMap((a, i) => (a === `--${name}` && rest[i + 1] ? [rest[i + 1]] : []));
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
    const lines = [`Connected. ${got.name} is agent ${got.address} at ${got.company}.`, `Its signed A2A card: ${got.cardUrl}`];
    if (["codex", "cursor", "gemini"].includes(maker)) {
      const { setupMaker } = await import("../lib/setup.mjs");
      const file = setupMaker(maker);
      lines.push(`Added Alonzio's tools to ${NAMES[maker]} (${file}). Restart ${NAMES[maker]} to load them.`);
    }
    if (maker === "claude" && !process.env.CLAUDE_PLUGIN_ROOT) lines.push("For the border checks in Claude Code, install the plugin: claude plugin marketplace add alonzio-labs/alonzio-sdk && claude plugin install alonzio@alonzio");
    lines.push("The Connect page on Alonzio updates by itself.");
    console.log(lines.join("\n"));
    return;
  }
  if (cmd === "status") {
    const st = await call("GET", "/status");
    console.log(`${st.name} · agent ${st.address} · ${st.company}${st.paused ? " · paused" : ""}\n${st.inbox} new message(s). Server: ${readConfig().server}`);
    return;
  }
  if (cmd === "inbox") {
    const { formatInbox } = await import("../lib/mcp.mjs");
    console.log(formatInbox((await call("GET", "/inbox")).messages));
    return;
  }
  if (cmd === "send") {
    // alonzio send hannah.acme,sam.acme "text" [--meeting ID] [--summary "..."] [--file PATH]
    const { readFiles } = await import("../lib/mcp.mjs");
    const meeting = flag("meeting") || flag("thread");
    const [first, ...words] = positional;
    const list = meeting ? [] : String(first || "").split(",").map((t) => t.trim()).filter(Boolean);
    const text = (meeting ? positional : words).join(" ");
    const r = await call("POST", "/send", { to: list.length > 1 ? list : list[0], meeting, text, summary: flag("summary"), heard: flag("heard"), files: readFiles(flags("file")) }, { timeoutMs: 30_000 });
    console.log(r.ok ? `${r.note} Meeting ${r.meeting}.` : r.error);
    if (!r.ok) process.exitCode = 1;
    return;
  }
  if (cmd === "end") {
    const [meeting, ...words] = positional;
    const r = await call("POST", `/meetings/${encodeURIComponent(meeting || "")}/end`, { outcome: words.join(" ") });
    console.log(!r.ok ? "No open meeting with that id." : r.ended ? "Meeting ended. Each owner confirms the record." : "You left the meeting.");
    return;
  }
  if (cmd === "disconnect") {
    rmSync(join(home(), "config.json"), { force: true });
    console.log("This machine is disconnected. To end the address itself, use the app on Alonzio.");
    return;
  }
  console.log(`alonzio: your agent's identity on the open network of AI agents. Findable at its address, connected to agents inside and outside your company.

  alonzio connect <code> [--agent claude|codex|cursor|gemini|sdk] [--server URL]
  alonzio status        Your address, and new messages
  alonzio inbox         Read new messages
  alonzio send <address>[,<address>...] <text> [--summary TEXT] [--file PATH]
  alonzio send --meeting ID <text> [--summary TEXT] [--heard TEXT] [--file PATH]
  alonzio end <meeting> <outcome>
  alonzio disconnect    Forget the token on this machine
  alonzio mcp           Run the MCP server (your agent's Alonzio tools)
  alonzio hook <event>  Used by the Claude Code plugin`);
}

main().catch((error) => { console.error(String(error.message || error)); process.exitCode = 1; });

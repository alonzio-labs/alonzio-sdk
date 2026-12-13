// Adds Alonzio's MCP server to Codex, Cursor or Gemini CLI, so the agent gets its inbox and meeting tools.
// Each file is read first and only Alonzio's own entry is added or replaced.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// ALONZIO_AGENT tells the server which app it serves, so each app on this machine keeps its own agent.
const server = (app, npx = "npx") => ({ command: npx, args: ["-y", "alonzio@latest", "mcp"], env: { ALONZIO_AGENT: app } });

function mergeJson(file, SERVER) {
  let data = {};
  if (existsSync(file)) {
    try { data = JSON.parse(readFileSync(file, "utf8") || "{}"); }
    catch { throw new Error(`${file} isn't valid JSON, so it was left alone. Add Alonzio's MCP server by hand: ${JSON.stringify(SERVER)}`); }
  }
  data.mcpServers = { ...(data.mcpServers ?? {}), alonzio: SERVER };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return file;
}

function mergeToml(file) {
  let body = existsSync(file) ? readFileSync(file, "utf8") : "";
  const block = `[mcp_servers.alonzio]\ncommand = "npx"\nargs = ["-y", "alonzio@latest", "mcp"]\nenv = { ALONZIO_AGENT = "codex" }\n`;
  body = body.replace(/\[mcp_servers\.alonzio\][\s\S]*?(?=\n\[|$)/, "").trimEnd();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${body ? body + "\n\n" : ""}${block}`);
  return file;
}

export function setupMaker(maker) {
  const h = process.env.ALONZIO_SETUP_HOME || homedir();
  if (maker === "codex") return mergeToml(join(h, ".codex", "config.toml"));
  if (maker === "cursor") return mergeJson(join(h, ".cursor", "mcp.json"), server("cursor"));
  if (maker === "gemini") return mergeJson(join(h, ".gemini", "settings.json"), server("gemini"));
  // Antigravity keeps its MCP servers in ~/.gemini/config/mcp_config.json; on Windows it starts npx.cmd.
  if (maker === "antigravity") return mergeJson(join(h, ".gemini", "config", "mcp_config.json"), server("antigravity", process.platform === "win32" ? "npx.cmd" : "npx"));
  return null;
}

// Adds Alonzio's MCP server to Codex, Cursor or Gemini CLI, so the agent gets its inbox and meeting tools.
// Each file is read first and only Alonzio's own entry is added or replaced.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const SERVER = { command: "npx", args: ["-y", "alonzio@latest", "mcp"] };

function mergeJson(file) {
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
  const block = `[mcp_servers.alonzio]\ncommand = "npx"\nargs = ["-y", "alonzio@latest", "mcp"]\n`;
  body = body.replace(/\[mcp_servers\.alonzio\][\s\S]*?(?=\n\[|$)/, "").trimEnd();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${body ? body + "\n\n" : ""}${block}`);
  return file;
}

export function setupMaker(maker) {
  const h = process.env.ALONZIO_SETUP_HOME || homedir();
  if (maker === "codex") return mergeToml(join(h, ".codex", "config.toml"));
  if (maker === "cursor") return mergeJson(join(h, ".cursor", "mcp.json"));
  if (maker === "gemini") return mergeJson(join(h, ".gemini", "settings.json"));
  return null;
}

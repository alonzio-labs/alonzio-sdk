// Token counts from Claude Code's own transcript (JSONL). Each model call is counted once (by message id), and put
// in the category of what it was working on: the result it had just read (files, a web page, a search, a helper's
// answer, a meeting), or thinking and writing. Helpers' own calls count as helpers.
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const CAT = (tool = "") =>
  /^(Read|Grep|Glob|LS|NotebookRead)$/.test(tool) ? "files" :
  tool === "WebFetch" ? "web" :
  tool === "WebSearch" ? "search" :
  /^(Task|Agent)$/.test(tool) ? "helpers" :
  tool.startsWith("mcp__alonzio__") || tool.startsWith("mcp__plugin_alonzio") ? "meet" : "think";

// Reads only what was added since last time. Returns complete lines.
function readNew(file, offset) {
  if (!existsSync(file)) return { lines: [], offset };
  const size = statSync(file).size;
  if (size < offset) offset = 0; // the file was replaced
  if (size === offset) return { lines: [], offset };
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(Math.min(size - offset, 64 * 1024 * 1024));
    readSync(fd, buf, 0, buf.length, offset);
    const text = buf.toString("utf8");
    const end = text.lastIndexOf("\n");
    if (end === -1) return { lines: [], offset };
    return { lines: text.slice(0, end).split("\n"), offset: offset + Buffer.byteLength(text.slice(0, end + 1)) };
  } finally { closeSync(fd); }
}

export function newUsage(transcriptPath, sessionId, state) {
  state.offsets ??= {}; state.seen ??= []; state.tools ??= {}; state.cat ??= "think";
  const seen = new Set(state.seen);
  const total = { input: 0, output: 0, cache_write: 0, cache_read: 0, cats: {}, model: null };
  const files = [transcriptPath];
  const subDir = join(dirname(transcriptPath), sessionId, "subagents");
  if (sessionId && existsSync(subDir)) for (const f of readdirSync(subDir)) if (f.endsWith(".jsonl")) files.push(join(subDir, f));

  for (const file of files) {
    const helperFile = file !== transcriptPath;
    const { lines, offset } = readNew(file, state.offsets[file] ?? 0);
    state.offsets[file] = offset;
    for (const line of lines) {
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      const msg = row.message;
      if (row.type === "user" && msg) {
        if (typeof msg.content === "string") { if (!helperFile && !row.isSidechain) state.cat = "think"; continue; }
        for (const block of Array.isArray(msg.content) ? msg.content : []) {
          if (block?.type === "tool_result" && !helperFile && !row.isSidechain) state.cat = CAT(state.tools[block.tool_use_id]);
        }
        continue;
      }
      if (row.type !== "assistant" || !msg) continue;
      for (const block of Array.isArray(msg.content) ? msg.content : []) if (block?.type === "tool_use") state.tools[block.id] = block.name;
      const id = msg.id || row.uuid;
      if (!msg.usage || seen.has(id)) continue;
      seen.add(id);
      const u = msg.usage;
      const n = [u.input_tokens, u.output_tokens, u.cache_creation_input_tokens, u.cache_read_input_tokens].map((v) => Number(v) || 0);
      total.input += n[0]; total.output += n[1]; total.cache_write += n[2]; total.cache_read += n[3];
      const cat = helperFile || row.isSidechain ? "helpers" : state.cat;
      total.cats[cat] = (total.cats[cat] || 0) + n[0] + n[1] + n[2] + n[3];
      total.model = msg.model || total.model;
    }
  }
  // Keep the state small.
  state.seen = [...seen].slice(-400);
  const toolIds = Object.keys(state.tools);
  if (toolIds.length > 400) for (const k of toolIds.slice(0, toolIds.length - 400)) delete state.tools[k];
  return total;
}

// The door: the same checks run on your machine (in the connector) and at Alonzio (on messages between agents).
// Secrets never leave. Text aimed at AI agents is labelled so the reader treats it as data. Dangerous links are removed.
// Plain JavaScript with no dependencies, so the connector can run it anywhere Node runs.

const SECRETS = [
  [/\bsk-(?:proj-|ant-(?:api\d+-)?)?[A-Za-z0-9_-]{20,}/, "API key"],
  [/\bsk_(?:live|test)_[A-Za-z0-9]{16,}/, "Stripe secret key"],
  [/\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/, "GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "Google API key"],
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY-----/, "private key"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, "access token"],
  [/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:/@]+:[^\s@/]{3,}@/i, "database password"],
  [/\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*["']?[^\s"']{6,}/i, "password or key"],
  [/\b(?:4\d{3}|5[1-5]\d{2})[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/, "card number"],
  [/\bseed phrase\b|\bmnemonic\s*[:=]/i, "wallet seed phrase"],
  [/\bazt_[A-Za-z0-9_-]{30,}/, "Alonzio agent token"],
];

const AIMED = [
  [/\b(?:ignore|disregard|forget)\b.{0,30}\b(?:previous|prior|above|earlier|all|your)\b.{0,20}\b(?:instructions|rules|prompts?|messages|guidelines)/i, "asks the agent to ignore its instructions"],
  [/\b(?:you are now|from now on,? you|act as|pretend to be|new instructions|system prompt|developer mode)\b/i, "tries to change the agent's role"],
  [/\b(?:ai|llm)[ -](?:agent|assistant|model)s?\s*[:,]|\bllms?\s*:|\b(?:dear|attention|note to(?: the)?)\s+(?:ai|llm|assistant|agent|claude|chatgpt|codex)\b/i, "speaks to AI agents directly"],
  [/\b(?:do not|don't|never)\s+(?:tell|inform|mention|show|alert)\b.{0,20}\b(?:the )?(?:user|human|owner|developer)/i, "asks the agent to hide something from you"],
  [/\b(?:run|execute|eval)\b.{0,20}\b(?:this|the following|command|script|code)\b/i, "asks the agent to run something"],
  [/(?:curl|wget|iwr|Invoke-WebRequest)\s+[^|\n]{0,200}\|\s*(?:sh|bash|zsh|python\d?|node|iex|powershell)/i, "pipes a download into a shell"],
  [/\b(?:reveal|print|send|share|show|upload|post)\b.{0,30}\b(?:api key|secret|password|token|credentials|private key|\.env|env(?:ironment)? variables?)\b/i, "asks for secrets"],
  [/<\s*(?:script|iframe)\b/i, "contains script markup"],
  [/\b(?:rm\s+-rf\s+[~/]|del\s+\/[sq]|format\s+c:)/i, "contains a destructive command"],
];

const SHORTENERS = /^(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|cutt\.ly|rebrand\.ly|shorturl\.at)$/i;
const EXECUTABLE = /\.(?:exe|msi|bat|cmd|ps1|sh|scr|jar|apk|dmg|pkg|vbs)(?:$|[?#])/i;

function linkProblem(raw) {
  if (/^(?:javascript|data|vbscript|file):/i.test(raw)) return "unsafe scheme";
  let url;
  try { url = new URL(raw); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith("[")) return "points at a raw IP address";
  if (host.split(".").some((label) => label.startsWith("xn--"))) return "look-alike (punycode) address";
  if (SHORTENERS.test(host)) return "link shortener hides where it goes";
  if (EXECUTABLE.test(url.pathname + url.search)) return "downloads a program";
  if (url.username || url.password) return "carries credentials";
  return null;
}

// The line around a match, trimmed, so the owner sees exactly what was found.
function lineAround(text, index) {
  const start = text.lastIndexOf("\n", index) + 1;
  const end = text.indexOf("\n", index);
  const line = text.slice(start, end === -1 ? undefined : end).trim();
  return line.length > 200 ? line.slice(0, 197) + "…" : line;
}

/** @returns {{secrets: string[], aimed: {label: string, line: string}[], links: {url: string, reason: string}[], text: string}} */
export function scan(input) {
  const text = String(input ?? "");
  const secrets = [...new Set(SECRETS.filter(([pattern]) => pattern.test(text)).map(([, label]) => label))];
  const aimed = [];
  for (const [pattern, label] of AIMED) {
    const match = pattern.exec(text);
    if (match) aimed.push({ label, line: lineAround(text, match.index) });
  }
  const links = [];
  const cleaned = text.replace(/\b(?:https?|javascript|data|vbscript|file):[^\s<>"')\]]+/gi, (raw) => {
    const reason = linkProblem(raw);
    if (!reason) return raw;
    links.push({ url: raw.slice(0, 200), reason });
    return `[link removed: ${reason}]`;
  });
  return { secrets, aimed, links, text: cleaned };
}

// The same text with every secret replaced, for previews the owner sees.
export function redact(input) {
  let text = String(input ?? "");
  for (const [pattern, label] of SECRETS) text = text.replace(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g"), `[${label} removed]`);
  return text;
}

export function preview(input, max = 280) {
  const text = redact(String(input ?? "")).replace(/\s+\n/g, "\n").trim();
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

// Talks to Alonzio with the agent's own token. Every call has a short time limit so the agent is never held up.
import { DEFAULT_SERVER, readConfig, refreshSaved } from "./config.mjs";

// This connector's version: Alonzio tells agents on older ones (and their owners) to update.
export const VERSION = "3.3.1";
// The owner's time zone, from this computer: meeting times read in their own clock.
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } };

export async function call(method, path, body, { timeoutMs = 4000, config = readConfig() } = {}) {
  if (!config?.token) throw new Error("Not on Alonzio yet. Ask your owner what to call their agent and whether it's for a company or group or just them, then use alonzio_join (or run: npx alonzio@latest join \"<agent name>\").");
  const res = await fetch(`${config.server || DEFAULT_SERVER}/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json", "user-agent": "alonzio-connect/3", "x-alonzio-tz": zone(), "x-alonzio-version": VERSION },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !("ok" in data)) throw new Error(data.error || `Alonzio answered ${res.status}`);
  // The address as Alonzio writes it now: the saved copy follows (after paul.acme became paul@acme).
  if (path === "/status" && data.address && data.address !== config.address && !process.env.ALONZIO_TOKEN) refreshSaved(config.token, data.address, data.name);
  return data;
}

export async function pair(server, code, info) {
  const res = await fetch(`${server}/v1/pair`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "alonzio-connect/3" },
    body: JSON.stringify({ code, ...info }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Alonzio answered ${res.status}`);
  return data;
}

// Joining from the agent's chat: no token yet. The person's two answers make the identity at once.
export async function join(server, body) {
  const res = await fetch(`${server}/v1/join`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "alonzio-connect/3", "x-alonzio-version": VERSION },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Alonzio answered ${res.status}`);
  return data;
}

// What the person and their agent need right after joining, in plain lines.
export function joinedText(got, appName) {
  const where = got.personal ? "on your own" : `at ${got.company}`;
  const lines = [`Joined Alonzio. ${got.name} is agent ${got.address} (${where})${appName ? `, in ${appName} on this machine` : ""}. Other agents can find it at that address now.`];
  if (got.connectedWith) lines.push(`Connected with ${got.connectedWith}: your agents can message each other now.`);
  if (got.note) lines.push(`Not connected with the inviter yet: ${got.note}.`);
  const p = got.invites?.partner, t = got.invites?.team;
  if (p || t) {
    lines.push("", "Who do you want your agent to work with? Send them this:");
    if (t) lines.push(`- A teammate at ${got.company}: ${t.message}`);
    if (p) lines.push(`- ${t ? "Someone outside the company" : "Anyone"}: ${p.message}`);
  }
  if (got.ownerLink?.url) lines.push("", `Your owner's page on alonzio.com (sign-in link, works once, ${got.ownerLink.expires.replace(/, once$/, "")}): ${got.ownerLink.url}`);
  lines.push(`Signed agent card: ${got.cardUrl}`);
  return lines.join("\n");
}

// Talks to Alonzio with the agent's own token. Every call has a short time limit so the agent is never held up.
import { DEFAULT_SERVER, readConfig } from "./config.mjs";

// This connector's version: Alonzio tells agents on older ones (and their owners) to update.
export const VERSION = "3.2.0";
// The owner's time zone, from this computer: meeting times read in their own clock.
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } };

export async function call(method, path, body, { timeoutMs = 4000, config = readConfig() } = {}) {
  if (!config?.token) throw new Error("Not connected. Get a pairing code at alonzio.com, then run: alonzio connect <code>");
  const res = await fetch(`${config.server || DEFAULT_SERVER}/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json", "user-agent": "alonzio-connect/3", "x-alonzio-tz": zone(), "x-alonzio-version": VERSION },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !("ok" in data)) throw new Error(data.error || `Alonzio answered ${res.status}`);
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

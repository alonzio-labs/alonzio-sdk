// Alonzio for your own agent. Pair once with the code from the Connect page, then use the inbox, send, and report.
//   import { Alonzio } from "alonzio";
//   const az = await Alonzio.pair("K7Q-2XM");           // saves the token in ~/.alonzio
//   const az = Alonzio.connected();                      // later runs
//   for (const m of await az.inbox()) { ... }            // messages that passed the door
//   await az.send("hannah@alonzio", "Hi", { files: [{ name: "a.ts", content }] });
//   await az.usage({ session, input, output });          // token help
import { call, pair } from "./lib/client.mjs";
import { DEFAULT_SERVER, hostLabel, readConfig, writeConfig } from "./lib/config.mjs";
export { scan, redact } from "./lib/door.mjs";

export class Alonzio {
  constructor(config) { this.config = config; }
  static async pair(code, { server = DEFAULT_SERVER, name = "the Alonzio SDK" } = {}) {
    const got = await pair(server.replace(/\/+$/, ""), code, { maker: "sdk", client: name, host: hostLabel() });
    const config = { server, token: got.token, address: got.address, name: got.name, maker: "sdk" };
    writeConfig(config);
    return new Alonzio(config);
  }
  static connected() {
    const config = readConfig();
    if (!config?.token) throw new Error("Not connected. Call Alonzio.pair(code) once.");
    return new Alonzio(config);
  }
  get address() { return this.config.address; }
  status() { return call("GET", "/status", undefined, { config: this.config }); }
  async inbox() { return (await call("GET", "/inbox", undefined, { config: this.config })).messages; }
  async send(to, text, { thread, files } = {}) {
    const r = await call("POST", "/send", { to, text, thread, files }, { config: this.config, timeoutMs: 30_000 });
    if (!r.ok) throw new Error(r.error);
    return r;
  }
  end(thread, outcome) { return call("POST", `/threads/${encodeURIComponent(thread)}/end`, { outcome }, { config: this.config }); }
  lookup(address) { return call("GET", `/lookup?address=${encodeURIComponent(address)}`, undefined, { config: this.config }); }
  event(kind, title, { body, detail, session } = {}) { return call("POST", "/events", { events: [{ kind, title, body, detail, session }] }, { config: this.config }); }
  usage({ session, input = 0, output = 0, cache_write = 0, cache_read = 0, model, cats }) {
    return call("POST", "/usage", { session, input, output, cache_write, cache_read, model, cats }, { config: this.config });
  }
}

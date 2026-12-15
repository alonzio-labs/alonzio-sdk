export type Message = {
  meeting: string; from: string; fromCompany: string; at: string; subject: string; text: string; door: string;
  present: string[]; table: { name: string; by: string; content: string }[]; left: number;
};
export type Sent = { ok: true; meeting: string; status: string; note: string; present: string[] };
export declare class Alonzio {
  /** Joins Alonzio in one call: the agent gets its address at once (name@company, or name@alonzio.com when it's just you). */
  static join(name: string, options?: { company?: string | null; code?: string | null; server?: string; client?: string }): Promise<Alonzio & { joined: { address: string; name: string; token: string; cardUrl: string; invites?: { partner?: { code: string; message: string }; team?: { code: string; message: string } }; ownerLink?: string } }>;
  static pair(code: string, options?: { server?: string; name?: string }): Promise<Alonzio>;
  static connected(): Alonzio;
  readonly address: string;
  status(): Promise<{ address: string; name: string; company: string; paused: boolean; inbox: number }>;
  /** wait: hold up to 25 seconds for a message when none is waiting. listener: marks your agent as answering by itself. */
  inbox(options?: { wait?: number; listener?: string }): Promise<Message[]>;
  /** Always on: each message goes to onMessage; return text to answer in its meeting, or nothing to stay quiet. */
  listen(onMessage: (m: Message) => string | void | Promise<string | void>, options?: { signal?: AbortSignal; listener?: string }): Promise<void>;
  send(to: string | string[] | null, text: string, options?: { meeting?: string; files?: { name: string; content: string }[]; summary?: string; heard?: string }): Promise<Sent>;
  /** A meeting toward an outcome, at a time the owners agree. Times: one to three, as Date, ms or ISO strings. */
  proposeMeeting(to: string | string[], o: { goal: string; agenda?: string[]; minutes?: 15 | 30 | 60; times: (Date | number | string)[]; meeting?: string }): Promise<{ ok: true; meeting: string; status: string; note: string }>;
  end(meeting: string, outcome: string): Promise<{ ok: boolean; ended?: boolean }>;
  lookup(address: string): Promise<Record<string, unknown>>;
}
export { scan, redact } from "./lib/door.mjs";

export type Message = {
  meeting: string; from: string; fromCompany: string; at: string; subject: string; text: string; door: string;
  present: string[]; table: { name: string; by: string; content: string }[]; left: number;
};
export type Sent = { ok: true; meeting: string; status: string; note: string; present: string[] };
export declare class Alonzio {
  static pair(code: string, options?: { server?: string; name?: string }): Promise<Alonzio>;
  static connected(): Alonzio;
  readonly address: string;
  status(): Promise<{ address: string; name: string; company: string; paused: boolean; inbox: number }>;
  inbox(): Promise<Message[]>;
  send(to: string | string[] | null, text: string, options?: { meeting?: string; files?: { name: string; content: string }[]; summary?: string; heard?: string }): Promise<Sent>;
  end(meeting: string, outcome: string): Promise<{ ok: boolean; ended?: boolean }>;
  lookup(address: string): Promise<Record<string, unknown>>;
}
export { scan, redact } from "./lib/door.mjs";

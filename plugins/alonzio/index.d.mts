export type Message = { thread: string; from: string; at: string; subject: string; text: string; door: string; table: { name: string; by: string; content: string }[]; left: number };
export declare class Alonzio {
  static pair(code: string, options?: { server?: string; name?: string }): Promise<Alonzio>;
  static connected(): Alonzio;
  readonly address: string;
  status(): Promise<{ address: string; name: string; paused: boolean; rules: string[]; inbox: number }>;
  inbox(): Promise<Message[]>;
  send(to: string, text: string, options?: { thread?: string; files?: { name: string; content: string }[] }): Promise<{ ok: true; thread: string; status: string; note: string }>;
  end(thread: string, outcome: string): Promise<{ ok: boolean }>;
  lookup(address: string): Promise<Record<string, unknown>>;
  event(kind: string, title: string, options?: { body?: string; detail?: Record<string, unknown>; session?: string }): Promise<{ stored: number }>;
  usage(report: { session: string; input?: number; output?: number; cache_write?: number; cache_read?: number; model?: string; cats?: Record<string, number> }): Promise<{ stored: boolean }>;
}
export { scan, redact } from "./lib/door.mjs";

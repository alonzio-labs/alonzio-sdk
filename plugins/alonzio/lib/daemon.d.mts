export type DaemonOptions = {
  agent: "auto" | "claude" | "codex" | "gemini" | "cursor" | "antigravity" | "command" | "http"; cwd: string; team?: DaemonOptions[]; bin?: string; run?: string; url?: string; brief?: string; briefText?: string;
  maxReplies: number; maxPerDay: number; timeoutMs: number; maxTurns: number; maxBudget: number; bare?: boolean; once?: boolean;
};
export type AskOwner = { question: string; choices: string[] };
export type Answer = { noReply: true; ask?: AskOwner } | { reply: string; summary?: string; heard?: string; ask?: AskOwner };
export const DEFAULTS: { maxReplies: number; maxPerDay: number; timeoutMs: number; maxTurns: number; maxBudget: number };
export function daemonOptions(raw: Record<string, unknown>): DaemonOptions | { error: string };
export function loadEnvFile(file?: string): number;
export function buildPrompt(o: Partial<DaemonOptions>, me: { name?: string; address?: string }, m: Record<string, any>, history: { who: string; text: string }[]): string;
export function parseAnswer(raw: unknown): Answer;
export function handle(o: DaemonOptions, me: { name?: string; address?: string }, m: Record<string, any>, state: { runs: number; meetings: Record<string, any>; day?: string }, log?: (line: string) => void): Promise<string>;
export function runDaemon(raw: Record<string, unknown>, options?: { log?: (line: string) => void; signal?: AbortSignal }): Promise<void>;
export function readSaved(): Record<string, unknown> | null;
export function save(o: DaemonOptions): Record<string, unknown>;

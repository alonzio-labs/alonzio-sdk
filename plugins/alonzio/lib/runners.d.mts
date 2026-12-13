export type Runner = { name: string; bin: string; stdin: boolean; keys: string[]; args: (o: Record<string, any>, prompt: string) => string[]; parse: (out: string) => string };
export const RUNNERS: Record<"claude" | "codex" | "gemini" | "cursor", Runner>;
export const AUTO: string[];
export const AGENTS: string[];
export function agentName(agent: string): string;
export function runOnce(o: Record<string, any>, prompt: string, message: unknown): Promise<unknown>;
export function checkRunner(o: Record<string, any>): Promise<string | null>;

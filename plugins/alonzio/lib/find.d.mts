export const PLACES: Record<"claude" | "codex" | "gemini" | "cursor", { names: string[]; dirs: string[]; deep: string[]; packages: string[] }>;
export function search(root: string, names: string[], depth?: number): string[];
export function newest(paths: string[]): string | null;
export function findBin(agent: string, options?: { path?: string }): string | null;

export function findAgentapi(dir?: string): string | null;
export function liveHub(dir?: string): { address: string; token: string } | null;
export function check(): { exe?: string; error?: string };
export function handOff(prompt: string, options?: { title?: string; timeoutMs?: number; env?: Record<string, string | undefined> }): Promise<string>;

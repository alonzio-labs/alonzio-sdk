export type Scan = { secrets: string[]; aimed: { label: string; line: string }[]; links: { url: string; reason: string }[]; text: string };
export function scan(input: unknown): Scan;
export function redact(input: unknown): string;
export function preview(input: unknown, max?: number): string;

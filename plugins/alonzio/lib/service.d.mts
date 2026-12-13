type Paths = { node?: string; bin?: string; cwd: string; log?: string; path?: string };
export function lastingInstall(bin?: string): boolean;
export function windowsScript(p: Paths & { log: string }): string;
export function launchdPlist(p: Paths & { log: string }): string;
export function systemdUnit(p: Paths): string;
export function install(cwd: string): string[];
export function uninstall(): string;

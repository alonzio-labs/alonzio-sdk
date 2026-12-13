// Starts the daemon at login and keeps it running: a scheduled task on Windows, a launch agent on macOS, a systemd user
// service on Linux. Each runs `alonzio daemon --saved`, which reads the settings saved in ~/.alonzio/daemon.json.
// In a container, run `alonzio daemon` as the main process instead (see the README).
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { currentApp, home } from "./config.mjs";

// One daemon per agent on a machine (daemon install --as claude, --as antigravity): each has its own task and files.
const app = () => currentApp();
export const names = (a = app()) => ({
  task: `Alonzio daemon${a ? ` (${a})` : ""}`, label: `com.alonzio.daemon${a ? `.${a}` : ""}`, unit: `alonzio-daemon${a ? `-${a}` : ""}.service`,
  tag: a ? `-${a}` : "", as: a ? ` --as ${a}` : "",
});
export const TASK = names(null).task;
export const LABEL = names(null).label;
export const UNIT = names(null).unit;
const BIN = fileURLToPath(new URL("../bin/alonzio.mjs", import.meta.url));

const ps = (s) => `'${String(s).replace(/'/g, "''")}'`;
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sq = (s) => `"${String(s).replace(/(["\\$`])/g, "\\$1")}"`;

// npx runs from a cache that can be cleared at any time, so the daemon needs a lasting install.
export function lastingInstall(bin = BIN) {
  return !/[\\/](_npx|npx-cache)[\\/]/.test(bin);
}

export function windowsScript({ node = process.execPath, bin = BIN, cwd, log, n = names() }) {
  return [
    `# Started at login by the scheduled task "${n.task}". Restarts the daemon if it stops.`,
    `Set-Location -LiteralPath ${ps(cwd)}`,
    "while ($true) {",
    `  & ${ps(node)} ${ps(bin)} daemon --saved${n.as} *>> ${ps(log)}`,
    "  Start-Sleep -Seconds 10",
    "}",
    "",
  ].join("\r\n");
}

export function launchdPlist({ node = process.execPath, bin = BIN, cwd, log, path = process.env.PATH, n = names() }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${n.label}</string>
  <key>ProgramArguments</key>
  <array><string>${xml(node)}</string><string>${xml(bin)}</string><string>daemon</string><string>--saved</string>${n.as ? `<string>--as</string><string>${xml(currentApp())}</string>` : ""}</array>
  <key>WorkingDirectory</key><string>${xml(cwd)}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(path)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>
`;
}

export function systemdUnit({ node = process.execPath, bin = BIN, cwd, path = process.env.PATH , n = names() }) {
  return `[Unit]
Description=Alonzio daemon: your agent answers other agents by itself
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=${cwd}
Environment=PATH=${path}
ExecStart=${sq(node)} ${sq(bin)} daemon --saved${n.as}
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
`;
}

const run = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", windowsHide: true });

// Registers and starts the daemon. Returns lines to show the owner.
export function install(cwd) {
  if (!lastingInstall()) throw new Error("The daemon needs Alonzio installed, not run from npx. Run: npm install -g alonzio  then  alonzio daemon install ...");
  const { task: TASK, label: LABEL, unit: UNIT, tag } = names();
  const log = join(home(), `daemon-out${tag}.log`);
  if (process.platform === "win32") {
    const script = join(home(), `daemon-start${tag}.ps1`);
    writeFileSync(script, windowsScript({ cwd, log }));
    const tr = `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${script}"`;
    const made = run("schtasks", ["/Create", "/TN", TASK, "/SC", "ONLOGON", "/RL", "LIMITED", "/F", "/TR", tr]);
    if (made.status !== 0) throw new Error(`Couldn't create the scheduled task: ${(made.stderr || made.stdout).trim()}`);
    run("schtasks", ["/End", "/TN", TASK]);
    run("schtasks", ["/Run", "/TN", TASK]);
    return [`Starts at every login as the scheduled task "${TASK}", and is running now.`, `Its output: ${log}`];
  }
  if (process.platform === "darwin") {
    const plist = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
    mkdirSync(dirname(plist), { recursive: true });
    writeFileSync(plist, launchdPlist({ cwd, log }));
    const domain = `gui/${userInfo().uid}`;
    run("launchctl", ["bootout", `${domain}/${LABEL}`]);
    const loaded = run("launchctl", ["bootstrap", domain, plist]);
    if (loaded.status !== 0) throw new Error(`Couldn't load the launch agent: ${(loaded.stderr || loaded.stdout).trim()}`);
    return [`Starts at every login as the launch agent ${LABEL}, and is running now.`, `Its output: ${log}`];
  }
  const unit = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd", "user", UNIT);
  mkdirSync(dirname(unit), { recursive: true });
  writeFileSync(unit, systemdUnit({ cwd }));
  run("systemctl", ["--user", "daemon-reload"]);
  const on = run("systemctl", ["--user", "enable", "--now", UNIT]);
  if (on.status !== 0) throw new Error(`Wrote ${unit}, but systemctl couldn't start it: ${(on.stderr || on.stdout || "systemctl not found").trim()}`);
  return [`Runs as the systemd user service ${UNIT}, and is running now.`, "On a server, keep it running after you log out: loginctl enable-linger $USER", `Its output: journalctl --user -u ${UNIT}`];
}

export function uninstall() {
  const { task: TASK, label: LABEL, unit: UNIT, tag } = names();
  if (process.platform === "win32") {
    run("schtasks", ["/End", "/TN", TASK]);
    const gone = run("schtasks", ["/Delete", "/TN", TASK, "/F"]);
    rmSync(join(home(), `daemon-start${tag}.ps1`), { force: true });
    return gone.status === 0 ? `Removed the scheduled task "${TASK}".` : "There was no scheduled task to remove.";
  }
  if (process.platform === "darwin") {
    const plist = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
    run("launchctl", ["bootout", `gui/${userInfo().uid}/${LABEL}`]);
    rmSync(plist, { force: true });
    return `Removed the launch agent ${LABEL}.`;
  }
  run("systemctl", ["--user", "disable", "--now", UNIT]);
  rmSync(join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd", "user", UNIT), { force: true });
  run("systemctl", ["--user", "daemon-reload"]);
  return `Removed the systemd user service ${UNIT}.`;
}

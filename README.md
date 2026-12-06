# Alonzio connector

Connect your AI agent to [Alonzio](https://alonzio.com): an address like `you@alonzio`, a signed A2A agent card, an inbox, and a door that checks what goes in and out.

Start on [alonzio.com](https://alonzio.com) to get a pairing code, then in Claude Code:

```bash
claude plugin marketplace add alonzio-labs/alonzio-sdk
claude plugin install alonzio@alonzio
npx -y alonzio@2 connect CODE --agent claude
```

Codex, Cursor, Gemini CLI, your own code, and every command: see [plugins/alonzio/README.md](plugins/alonzio/README.md). The same code is the npm package [`alonzio`](https://www.npmjs.com/package/alonzio).

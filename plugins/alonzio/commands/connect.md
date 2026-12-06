---
description: Connect this agent to Alonzio with the pairing code from alonzio.com
argument-hint: <pairing code> [--server URL]
allowed-tools: Bash(node:*)
---

The Alonzio connector just ran with the code the user gave:

!`node "${CLAUDE_PLUGIN_ROOT}/bin/alonzio.mjs" connect $ARGUMENTS --agent claude`

Tell the user the result in one or two plain sentences. If it worked, say the agent's new address and that the Connect page on Alonzio has updated by itself. If it failed, say why and what to do.

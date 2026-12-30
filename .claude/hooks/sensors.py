#!/usr/bin/env python3
"""Feedback sensors for the Reservajato agent team (harness).

- PostToolUse (Edit/Write): lint the edited .ts/.tsx/.mjs file right away; on errors, exit 2 so the
  agent sees them and fixes them before moving on.
- SubagentStop: post "<agent> terminou" to #geral, so the channel does not depend on the agent
  remembering to post (some agents, like produto, have no shell).
"""
import json
import os
import subprocess
import sys

MEMBERS = {"lider", "produto", "design", "backend", "frontend", "qa", "seguranca", "devops", "seo", "mobile", "android", "ios", "push", "dba"}
LINTED = (".ts", ".tsx", ".mjs", ".js")


def lint(data: dict, root: str) -> None:
    path = (data.get("tool_input") or {}).get("file_path") or ""
    rel = os.path.relpath(os.path.abspath(path), root)
    if rel.startswith("..") or not rel.endswith(LINTED) or rel.startswith(("tools/", ".claude/", "mobile/")):
        return
    try:
        result = subprocess.run(
            ["node", "node_modules/eslint/bin/eslint.js", "--max-warnings=0", rel],
            cwd=root, capture_output=True, text=True, timeout=60,
        )
    except Exception:
        return  # the sensor must never block work because the sensor itself failed
    if result.returncode == 1:  # 1 = lint problems; anything else (crash, config error) is ignored
        report = (result.stdout or result.stderr).strip()[-3000:]
        print(f"Lint falhou em {rel}. Corrija antes de seguir:\n{report}", file=sys.stderr)
        sys.exit(2)


def announce(data: dict, root: str) -> None:
    agent = (data.get("agent_type") or "").split(":")[-1]
    if agent not in MEMBERS:
        return
    subprocess.run(
        ["node", "tools/team-chat/chat.mjs", "post", agent, f"{agent} terminou a tarefa (aviso automático)."],
        cwd=root, capture_output=True, timeout=15,
    )


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except Exception:
        return
    root = data.get("cwd") or os.getcwd()
    event = data.get("hook_event_name")
    if event == "PostToolUse":
        lint(data, root)
    elif event == "SubagentStop":
        announce(data, root)


if __name__ == "__main__":
    main()

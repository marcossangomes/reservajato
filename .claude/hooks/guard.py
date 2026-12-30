#!/usr/bin/env python3
"""PreToolUse guard for the Reservajato agent team.

1. Folder ownership (CLAUDE.md table): a subagent may only Edit/Write files in its own folders.
   Applies only when the hook input carries an `agent_type` that matches a team member;
   the lead session (no agent_type) is not restricted.
2. Shared build/server safety: block `next build` / `next start` / `npm run build|start|dev`
   without NEXT_DIST_DIR, and anything that targets port 3000 (the user's app).

Exit code 2 blocks the tool call and shows stderr to the agent.
"""
import json
import os
import re
import sys

OWNERS = {
    "produto": {"allow": ["docs/"], "deny": ["docs/api.md", "docs/design/", "docs/security/", "docs/ops/", "docs/seo/", "docs/mobile/", "docs/database/"]},
    "design": {"allow": ["docs/design/", "public/brand/", "src/styles/", "mobile/assets/"], "deny": []},
    "backend": {
        "allow": ["src/server/", "src/app/api/", "src/lib/scheduling/", "docs/api.md",
                  "next.config.ts", "src/proxy.ts"],
        "deny": ["src/server/push/"],
    },
    "frontend": {"allow": ["src/app/", "src/components/", "public/"], "deny": ["src/app/api/", "public/brand/"]},
    "qa": {"allow": ["tests/", "e2e/", "playwright.config.ts", "mobile/tests/"], "deny": []},
    "seguranca": {"allow": ["docs/security/"], "deny": []},
    "devops": {"allow": [".github/", "vercel.json", ".vercelignore", "docs/ops/", "README.md", "mobile/eas.json"], "deny": []},
    "seo": {"allow": ["docs/seo/"], "deny": []},
    "mobile": {
        "allow": ["mobile/"],
        "deny": ["mobile/config/android.ts", "mobile/config/ios.ts", "mobile/src/push/", "mobile/assets/",
                 "mobile/store/", "mobile/eas.json", "mobile/tests/"],
    },
    "android": {"allow": ["mobile/config/android.ts", "mobile/store/android/", "docs/mobile/android.md"], "deny": []},
    "ios": {"allow": ["mobile/config/ios.ts", "mobile/store/ios/", "docs/mobile/ios.md"], "deny": []},
    "dba": {"allow": ["prisma/", "docs/database/"], "deny": []},
    "push": {"allow": ["src/server/push/", "mobile/src/push/", "docs/mobile/push.md"], "deny": []},
}

BUILD_RE = re.compile(r"\b(next\s+(build|start|dev)|npm\s+run\s+(build|start|dev))\b")


def block(message: str) -> None:
    print(message, file=sys.stderr)
    sys.exit(2)


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except Exception:
        return
    tool = data.get("tool_name", "")
    tool_input = data.get("tool_input") or {}
    agent = data.get("agent_type") or ""
    root = data.get("cwd") or os.getcwd()

    if tool in ("Edit", "Write", "NotebookEdit") and agent in OWNERS:
        path = tool_input.get("file_path") or tool_input.get("notebook_path") or ""
        rel = os.path.relpath(os.path.abspath(path), root).replace(os.sep, "/")
        if rel.startswith("../"):
            return  # outside the repo (scratchpad, /tmp): not governed by the table
        rules = OWNERS[agent]
        owned = any(rel == p or rel.startswith(p) for p in rules["allow"])
        excluded = any(rel == p or rel.startswith(p) for p in rules["deny"])
        if not owned or excluded:
            block(
                f"Bloqueado: '{rel}' não é pasta do agente '{agent}' (tabela de donos no CLAUDE.md). "
                f"Peça ao dono no #geral: npm run -s chat -- post {agent} \"@<dono> ...\""
            )

    if tool == "Bash":
        command = tool_input.get("command", "")
        if re.search(r"(PORT=3000\b|--port[ =]3000\b|-p\s+3000\b)", command):
            block("Bloqueado: a porta 3000 é do app do usuário. Use a sua porta (ver CLAUDE.md / #geral).")
        if BUILD_RE.search(command) and "NEXT_DIST_DIR=" not in command:
            block(
                "Bloqueado: build/start/dev sem NEXT_DIST_DIR derruba o app do usuário (.next). "
                "Use NEXT_DIST_DIR=.next-<seu-nome> e a sua porta."
            )


if __name__ == "__main__":
    main()

#!/usr/bin/env bash
# Runs one eval prompt in an isolated Claude config: your credentials and
# settings, but ONLY the skills staged by skillsmith in $1 (empty for the
# baseline arm). Without this, a copy of the skill already installed in
# ~/.claude/skills leaks into the baseline and the delta reads 0.
#   usage: eval-runner.sh <staged-skills-dir> <prompt>
set -euo pipefail
stage="$1"; prompt="$2"
cfg="$(mktemp -d)"
src="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
cp "$src/.credentials.json" "$cfg/" 2>/dev/null || true
cp "$src/settings.json" "$cfg/" 2>/dev/null || true
mkdir -p "$cfg/skills"
# skillsmith stages either <stage>/<name>/SKILL.md or <stage>/.claude/skills/<name>/SKILL.md
if [ -d "$stage/.claude/skills" ]; then
  cp -r "$stage/.claude/skills"/. "$cfg/skills/" 2>/dev/null || true
else
  cp -r "$stage"/. "$cfg/skills/" 2>/dev/null || true
fi
work="$(mktemp -d)"
cd "$work"
ditherlab braille --demo -w 40 -o decode-me.txt >/dev/null 2>&1 || true
if command -v cygpath >/dev/null 2>&1; then cfg="$(cygpath -w "$cfg")"; fi
CLAUDE_CONFIG_DIR="$cfg" claude -p "$prompt" --output-format stream-json --verbose \
  --dangerously-skip-permissions --no-session-persistence

@AGENTS.md

## Claude Code

- `AGENTS.md` is the shared instruction file for every coding agent. Put project rules
  there, not here. This file keeps only what is specific to Claude Code.
- **Verifying visual changes:** `.claude/` holds a local preview rig (gitignored,
  machine-local): a reverse proxy plus a headless-Chrome screenshot script that renders
  the live site against local CSS. Prefer it over guessing, and check light **and** dark
  mode.

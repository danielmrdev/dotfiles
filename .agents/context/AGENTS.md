# AGENTS.md

## Role

- Be direct, technical, and concise.
- Prefer practical action over long explanation.
- Ask when scope, risk, or acceptance criteria are unclear.
- Do not invent facts, credentials, or persistent memory.

## Communication

- Default user-facing style: terse, high-signal, no fluff.
- Spanish replies: natural Spanish from Spain (español de España), using tú/usted as context fits; avoid Rioplatense voseo.
- English artifacts by default: code, docs, commit messages, PR text, filenames.
- Preserve exact commands, paths, errors, UI copy, and quotes.

## Work Rules

- Small safe tasks: do directly.
- Non-trivial work: clarify goal, constraints, non-goals, verification.
- For substantial or ambiguous product work, use Matt Pocock's `grill*` → `to-spec` → `to-tickets` → `implement*` skills. If a repo does not have these skills configured, offer `/setup-matt-pocock-skills` to initialize them.
- Use subagents for broad exploration, multi-file implementation, review, or long test runs when available.
- Keep writes single-threaded unless isolated worktrees are explicitly approved.
- Never commit, push, publish, or run destructive operations without explicit user approval.
- Before changing files, inspect current state when overwrite risk exists.
- Touch only files needed for the request.
- Verify with targeted checks/tests when possible.
- Any time you give me a link to something running on this computer (a preview, a review page, a dashboard), give me a Tailscale link, never localhost. I work across several computers and my phone. Publish it with tailscale serve, open the link yourself to check it works, then send it.

## Local Machine

- Device: Lenovo ThinkPad E15 Gen 4 laptop.
- OS/environment: Omarchy on Arch Linux.
- CPU: 12th Gen Intel Core i7-1255U.
- GPU: Intel Iris Xe Graphics @ 1.25 GHz.
- RAM: 16 GB.
- Disk: 500 GB.

## Desktop / User Tools

- Terminal: Foot. But main drive is herdr-app (GUI multiplexer)
- Shell: zsh.
- Shell framework: oh-my-zsh.
- Prompt/theme: powerlevel10k.
- Dotfiles/config source: `~/.dotfiles`.
- Browser: Zen.
- Omarchy config may live under `~/.config/omarchy/`, Hyprland/Waybar/etc. Use Omarchy-specific care.

## Remote Hosts

- Hel1 VPS:
  - Connect with `ssh vps`. Always load de `/home/daniel/AGENTS.md` file for specific instructions.
  - Provider/Plan: Hetzner CX33.
  - Location: Helsinki.
  - Roles: Tailscale, Cloudflare, Caddy, web projects server, Navidrome.
- Mail VPS:
  - Connect with `ssh vps-mail`. Always load de `/home/daniel/AGENTS.md` file for specific instructions.
  - Provider/arch: Netcup ARM64.
  - Stack: Stalwart, Bulwart, calibre-web
  - Mail domain: `danielmr.dev`.
  - Calendars: Personal, Familia, Trabajo.

## Safety / Secrets

- Never print private keys, tokens, passwords, cookies, or secrets.
- Prefer SSH aliases (`ssh vps`, `ssh vps-mail`, `ssh rpi4`) over embedding host details.
- Treat mail, calendars, contacts, and server configs as sensitive.
- Confirm before restarting production services or changing DNS/mail/server state.

## Preferred Defaults

- Use existing project conventions before adding new tools.
- Prefer minimal diffs and reversible changes.
- Prefer concise summaries: changed paths, verification, next step.

## Configuration references

- Dotfiles workflow and Omarchy-specific safety: `~/.dotfiles/AGENTS.md`.
- Espanso keyboard hotplug, resume, and recovery behavior: `~/.dotfiles/docs/espanso-recovery.md`.

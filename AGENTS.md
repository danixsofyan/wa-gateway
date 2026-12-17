# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Cursor, Copilot, and others) working in this repository. Humans should read it too.

## Before you write any code

Do these at the start of **every** session, including after context compaction:

1. Read this file completely.
2. Read [docs/engineering-standard.md](docs/engineering-standard.md). It is the binding standard for this repository.
3. Read [docs/quality.md](docs/quality.md) to see what is measured and what is still open.
4. Skim the ADRs in [docs/adr/](docs/adr/) that touch the area you are changing.
5. Read `.agents/HANDOFF.md` (gitignored), and your persistent memory for this project. Continue from "Next steps".
6. Run `git status` and `git log --oneline -10` so you know the current state.

If a request conflicts with the standard, stop and ask. Do not silently deviate, and do not silently comply.

## Session continuity

Compaction, resume, clear, and switching agents all lose context. Keep `.agents/HANDOFF.md` current, with these sections:

- Current goal (quote the user's latest instruction)
- Done (verified), each item with its proof
- In progress
- Next steps
- Decisions and constraints
- Gotchas
- How to verify

Update it after each milestone, before long-running commands, and before you stop. Move lasting knowledge into memory, this file, an ADR, or the docs. Claude Code injects the handoff automatically through `.claude/hooks/session-context.sh` on every session start, including after compaction.

## Project

- **What it is:** Self-hosted multi-number WhatsApp gateway (Baileys) with per-client tokens and webhooks, like Fonnte. Used by the Sedarikini shop and future shops.
- **Stack:** Node 24 (TypeScript run with native type stripping), Baileys 7, pino, Docker Compose behind Nginx Proxy Manager
- **Owner:** Personal project of Dani; first host is an office LAN server (details in .agents/HANDOFF.md, not in the public repo)
- **Production:** https://wa.digi-x.store
- **Deploys from:** `main`; a `v*` tag publishes the GHCR image that hosts pull with `deploy/update.sh` (see README)

## Commands

| Purpose           | Command                                     |
| ----------------- | ------------------------------------------- |
| Install           | `npm ci`                                    |
| Dev server        | `ADMIN_TOKEN=dev DATA_DIR=./data npm start` |
| Lint (0 warnings) | `npm run typecheck (no separate linter)`    |
| Format check      | `npm run format:check`                      |
| Typecheck         | `npm run typecheck`                         |
| Tests             | `npm test`                                  |
| Migrations        | `none (no database; sessions.json)`         |

Definition of done for every change: all of the checks above pass on the **whole** repository, the behavior was observed in the running app, and the docs, `.env.example`, and `CHANGELOG.md` are updated. Do not run production builds locally; CI builds.

## Non-negotiable rules

- No secrets in code, commits, logs, or URLs. `.env*` files are never committed; `.env.example` lists exactly what the code reads.
- Validate every input on the server with a schema. Check authorization and ownership from the session on every endpoint.
- Required configuration fails hard. Never write `process.env.X || 'default'` outside the env module.
- No debug logging (`console.log`). No swallowed errors. No stack traces in responses.
- Use parameterized queries only. Sanitize user HTML on write. Detect upload types from magic bytes.
- Migrations are generated from the schema, make one change each, and are never edited after being applied.
- Table names: not applicable (no database).
- Commits follow Conventional Commits in English, imperative, with a subject of at most 72 characters, one feature per commit. No `Co-Authored-By` trailers and no AI attribution.
- Never force-push or push directly to protected branches. Destructive or outward-facing actions need explicit approval in the conversation.
- No code comments, except a non-obvious external constraint, a `WORKAROUND:`, or a tool directive.

## Project-specific rules

- Never log message text, phone numbers, tokens or WhatsApp keys.
- The gateway only answers; never add broadcast or bulk-send features (ban risk, ADR 0001).
- Every endpoint needs the admin token or the session token; `/health` is the only open path.
- Keep the webhook payload backward compatible; clients deduplicate on `id`.

## Where things live

| Path              | Contents                                                   |
| ----------------- | ---------------------------------------------------------- |
| `src/main.ts`     | HTTP server, admin and client routes                       |
| `src/whatsapp.ts` | One Baileys connection per session, forwarding, send queue |
| `src/sessions.ts` | Session registry, token hashing, `sessions.json`           |
| `docs/adr/`       | Decisions                                                  |

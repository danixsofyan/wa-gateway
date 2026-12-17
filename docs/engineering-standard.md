<!-- Copied from engineering-standard v1.2 on 2026-12-17. Edit the global standard, then run scripts/adopt.sh <project> <stacks> --update. Project-specific rules belong in AGENTS.md. -->

# Engineering Standard

**Version 1.2 · 2026-12-03**

This is the default standard for every project I start. A project may tighten a rule, or turn one off by recording an ADR. It may never loosen a rule silently.

It is distilled from the JumpaPay engineering standard (GTP framework: NIST CSF 2.0 + DevSecOps, OWASP ASVS L2, Google and Stripe engineering practices) with everything payment-, cluster-, or company-specific removed. Stack details live in `stacks/` (`go.md`, `nextjs.md`, `postgres.md`).

Status words used below:

- **MUST**: required. A violation blocks merge.
- **SHOULD**: the default. Deviating needs a reason in the PR or an ADR.
- **MAY**: optional.

---

## 0. Rules for AI coding agents

Every AI agent working in a project that adopts this standard **MUST**:

1. Read the project's `AGENTS.md` and the standard it links before writing any code. Re-read them at the start of every session, including after context compaction.
2. Stop and ask when a request conflicts with this standard, for example "hardcode this key", "skip the tests", or "force-push to main". Do not silently deviate. Do not silently comply either.
3. Prove claims by running the check. "Lint passes", "tests pass", "deployed", and "no vulnerabilities" are statements about command output, not intentions. Quote the command.
4. Follow the commit rules in §2 exactly. Add no `Co-Authored-By` trailers or AI attribution unless the project says otherwise.
5. Never run destructive or outward-facing actions without explicit approval in the conversation. This covers force-push, dropping data, rotating production secrets, publishing, and sending messages.
6. Keep secrets out of chat, logs, commits, and URLs. When a secret appears in the conversation, use it only for its stated purpose and recommend rotation afterwards. Read OTPs and passwords into a temp file (mode 600), pass them by file or variable, never print them, and delete the file when done.
7. Before designing tables, ask "Is this a PT APi project?" unless the path or repository makes it obvious, then apply the table-prefix rule in §6.
8. **Browser QA:**
   - Never touch, navigate, reload, or close the user's own browser tabs. Open your own tab, work only there, and close only that tab.
   - On a memory-constrained laptop, run one browser agent at a time.

### Session continuity (compaction and agent handover)

Context is lost when a conversation is compacted, a session is resumed or cleared, or a different agent takes over. Work must survive all of these:

1. **The handoff file.** Every project keeps `.agents/HANDOFF.md` (gitignored), with these sections: Current goal, Done (verified), In progress, Next steps, Decisions and constraints, Gotchas, and How to verify.
2. **Read before acting.** At the start of every session, and after every compaction, resume, or handover, the agent MUST first:
   - read `AGENTS.md`, the engineering standard, its persistent memory index and the memory files relevant to the project, and `.agents/HANDOFF.md`;
   - check the git log and status;
   - continue from "Next steps".
   It does not redo verified work, and it does not re-ask decisions that are already recorded.
3. **Write as you go.** The agent updates the handoff after each milestone, before a long-running command, and before it stops. It does not wait for compaction, because compaction gives no warning. Each entry records verified facts with their proof and the user's latest instruction, quoted.
4. **Durable knowledge leaves the handoff.**
   - Facts that stay true belong in the agent's persistent memory, or in `AGENTS.md`, an ADR, or the docs when they concern the project.
   - The handoff holds only the current state of work.
5. **Enforce it with the harness.** For Claude Code, `.claude/settings.json` runs `.claude/hooks/session-context.sh` on every `SessionStart` (startup, resume, clear, and compact). The hook injects these instructions, the handoff, and the git state into the new context. For other agents, start each session with: "Read AGENTS.md and .agents/HANDOFF.md, then continue."
6. **Memory hygiene.** Memory must be verified before it is relied on: a remembered file, flag, or command may have changed. When a memory turns out wrong, correct or delete it in the same session.

## 1. Quick reference

### Never

```
✗ Hardcode secrets, API keys, passwords, or tokens in source code
✗ Commit .env files, database dumps, production logs, or exports with real tokens
✗ Expose stack traces or internal errors in API responses
✗ Store passwords with anything but argon2id or bcrypt (cost ≥ 12)
✗ Leave console.log or fmt.Println debugging in production code (use the structured logger)
✗ Write logs to files from inside the app (stdout only, 12-factor)
✗ Swallow errors (empty catch, `_ =` in Go)
✗ Store money as FLOAT (use NUMERIC(18,2) or integer minor units)
✗ Use OFFSET pagination on tables that grow without bound (use keyset/cursor)
✗ Hardcode business values (prices, fees, regions, plans, brand) that belong in the database
✗ Fall back silently on required configuration (`process.env.X || "default"` in production)
✗ Render user HTML without sanitizing it
✗ Push or force-push directly to protected branches; deploy outside CI/CD
✗ Run a production build on a developer laptop when CI can build it
✗ Use non-English identifiers, file names, log messages, or comments (user-facing text may use the product's language)
✗ Use `any`, `@ts-ignore`, or an `eslint-disable` without a written reason
✗ Call hooks conditionally or set state during render
✗ Copy and paste logic; extract it once and reuse it
```

### Always

```
✓ .env.example lists exactly the variables the code reads (no stale ones)
✓ Conventional Commits, English, imperative
✓ Authentication and authorization on every endpoint, ownership checked from the session
✓ Validate every input on the server with a schema (whitelist, not blacklist)
✓ A health endpoint that reports the running commit
✓ A request ID created at the edge and carried through logs and outbound calls
✓ CHANGELOG.md updated on every release; SemVer annotated tags
✓ Architecture decisions recorded as ADRs in docs/adr/
✓ CI green before merge: lint, format check, typecheck, tests, secret scan, dependency audit
✓ Daily backups with a restore actually tested every month
```

## 2. Git and version control

### Branches

- Branch names are lowercase with hyphens: `feature/{issue}-{short-desc}`, `fix/…`, `hotfix/…`, `chore/…`, `docs/…`, `release/{version}`. Use the issue number when there is one.
- One branch, one concern. Delete merged branches within 7 days.
- Tiers: solo or OSS projects SHOULD use `main` plus preview deployments. Teams with environments use `development → staging → main`, and promotion happens only through PRs.
- Protected branches (`main`, plus `staging` when it exists) MUST have: required status checks, branch up to date before merge, no force-push, no deletion. Teams also require one approving review with stale approvals dismissed.

### Commits

Format `<type>(<scope>): <subject>`.

- Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`, `style`, `revert`.
- The subject is imperative and lowercase, has no trailing period, is at most 72 characters, and is in English.
- No vague subjects ("WIP", "update", "fix bug"). The body explains *why* when it is not obvious.
- One feature per commit. History stays readable as a list of features.

### Pull requests

- The title follows Conventional Commits. Each PR covers one concern and SHOULD stay ≤ 400 changed lines.
- Use the PR template (`templates/pull_request_template.md`): summary, type of change, how to test, checklist, related issue, and screenshots for UI.
- The reviewer checks logic, secrets, swallowed errors, logging on critical paths, authorization, and migrations.
- Ping the reviewer after 3 idle days.

### Releases

- SemVer. Use annotated tags: `git tag -a vX.Y.Z -m "release: vX.Y.Z"`.
- `CHANGELOG.md` uses Keep a Changelog: `## [x.y.z] - YYYY-MM-DD` with Added, Changed, Fixed, Security, and Removed sections.

### Secrets in git

- No hardcoded environment values or credentials anywhere in the repository: not as code defaults (`envDefault`, `?? "..."`, `const defaultPassword`), not in `.env*`, docs, scripts, CI files, or tests that reuse real values. Secrets come only from the runtime environment or the secret manager, and a required secret fails hard at startup.
- Assume a leaked credential cannot be rotated. If one reaches git history, purge it from every commit (`git filter-repo --replace-text`) before anything is pushed, then expire the reflog and gc. Rotation, when possible, is in addition to the purge, not instead of it.
- Secret scanners miss plain passwords. Before a push, also search the history for known values and for patterns such as `PASSWORD=`, `SECRET=`, `_KEY=`, and DSNs with an inline password.

- Install a gitleaks pre-commit hook (`gitleaks git --pre-commit --staged`), and run gitleaks in CI.
- When a secret leaks: **revoke it first**, then rotate it everywhere it is used, invalidate sessions if relevant, clean the history with `git filter-repo`, and audit access logs.

## 3. Code

### General

- Name things for what they are, in English, following the language's conventions (Go: `MixedCaps`, exported `PascalCase`; TypeScript: `camelCase` values, `PascalCase` types and components, `SCREAMING_SNAKE` constants). Avoid ad-hoc abbreviations. Only strings shown to users may be in the product's language; keep them in one place per feature (constants or locale files).
- **Clean architecture.** Dependencies point inward: transport (HTTP handlers, route handlers, UI) → application services (use cases) → domain (types, rules) ← infrastructure (repositories, external clients) behind interfaces owned by the inner layer. Handlers parse, validate, call one service, and map the result; they hold no business rules or SQL. Services hold no HTTP or framework types.
- **No duplication.** Logic that appears twice is extracted before a third copy. Run a duplication check (Sonar duplications < 3% on new code, or `jscpd`/`dupl`) in CI.
- **Small units.** Functions stay below cognitive complexity 15 (Sonar `S3776`) and around 50 lines. A component or module that mixes data loading, state, and rendering for several concerns is split by concern.
- **Order of work.** Make the code follow the architecture first, then run the full test suite once, then run the quality gates (Sonar, DefectDojo). Fixing gate findings on code that is about to be restructured is waste, and so is running the full suite twice on the same tree. During a refactor run only the tests of the files you touch.
- **Clean architecture checklist** (every change is reviewed against it):
  - Handler or route: parse, validate, call one use case, map the result. No SQL, no business rules, no direct database pool.
  - Service: business rules only; no HTTP, framework, or UI types. Depends on interfaces it owns.
  - Repository: persistence only, behind an interface; returns domain types.
  - Frontend page: a data hook (fetching, mutations, state) plus presentational components; a component renders and does not fetch.
  - Shared logic lives once (helpers, hooks, API client); a second copy is extracted before a third appears.
  - Limits: files < 800 lines, functions < 50 lines and cognitive complexity ≤ 15, components < 300 lines.
- **Lint is a gate.** Linters run with zero warnings allowed (`--max-warnings 0`, `golangci-lint` 0 issues). A rule is relaxed only by an ADR; a single suppression carries a reason on the same line.
- Files SHOULD stay under **800 lines**. Generated files are exempt. When the same large file exists in several apps, remove the duplication before splitting.
- No dead code and no commented-out code. Delete it; git remembers.
- **Comments.** No comments by default. The code says *what*; the *why* goes in commit messages, PR descriptions, and ADRs. When a comment is unavoidable it is short, in English, and only one of:
  - a non-obvious external constraint, such as a vendor quirk or a spec requirement;
  - a workaround, written as `WORKAROUND: … (see #issue)`;
  - an annotation a tool needs (API doc generators such as swag, compiler or linter directives).
- **Configuration fails hard.** Parse and validate all environment variables at startup with a schema. Required values throw in production. A development default is allowed only when it is explicitly scoped to development, and the build phase stays silent so an image can be built without secrets.
- Values compiled into the client at build time (such as `NEXT_PUBLIC_*`) are fixed per build and cannot differ per tenant or environment at runtime. Treat them as such.
- Business values live in the database or in settings, and are editable without a deploy. Use cache-aside and invalidate on write.

### Errors and logging

- Never return internal errors to clients. Log them with context; respond with a generic message and a stable error code.
- Logs are structured JSON on stdout. Every line carries `level`, ISO-8601 `time`, `service`, and `request_id`, plus `user_id` and `duration_ms` where known.
- Redact passwords, tokens, API keys, cookies, and `Authorization` headers in the logger configuration, not by hand at each call site.
- Levels: DEBUG never runs in production. INFO records state changes, WARN records recoverable anomalies, ERROR records failed operations, and FATAL is used only at startup.
- Request IDs: read `X-Request-ID` or generate one at the edge, echo it in the response, and forward it on outbound calls.

### Validation lessons (learned the hard way)

- Schema libraries with defaults: an update schema MUST NOT inject defaults into omitted fields. In zod 4, `.default()` still applies inside `.partial()`. Build update schemas from a base without defaults. Keep a test that proves an omitted field stays omitted.
- Validate IDs in path parameters (for example as UUIDs) so malformed input becomes a 400, not a database error and a 500.
- Map unique violations (Postgres `23505`) to 409 everywhere.
- New format rules (a 16-digit national ID, past-only dates) apply only to new or changed values. Migrated, imported, or OCR data that predates the rule keeps loading and saving unchanged. Model real exceptions explicitly (foreign citizens, passports) instead of forcing them through the rule.

## 4. API design

- URLs are kebab-case, use plural nouns, and are written in English. The HTTP method is the verb and IDs go in the path. Non-CRUD actions use `POST /resources/{id}/{verb}`.
- Query parameters: filters by field name, `sort` and `order`, `search`, `cursor` and `limit` (or `page` and `limit` for small admin lists), `from` and `to` in ISO-8601 with a timezone.
- Status codes: 200, 201 (create), 204 (delete), 400 (validation), 401, 403, 404, 409 (conflict or duplicate), 413, 415, 422, 429, 500, 502, 503.
- **Error shape** is stable and documented. The default is `{ "error": { "code": "XX-4001", "message": "…", "details": [{ "field": "…", "message": "…" }] } }`, with a project prefix instead of `XX`. A project MAY use a simpler shape, but it MUST be the same shape across all endpoints.
- Versioning: bump the major version only for breaking changes. Keep the old version for at least 6 months, and announce retirement with the `Deprecation: true` and `Sunset: <date>` headers.
- Rate limits respond with `429` and send `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`. Defaults:
  - login: 5 per 15 minutes per IP and per account, with backoff;
  - other auth endpoints: 10 per minute per IP;
  - writes: 10 per minute per IP;
  - public reads: 60 per minute per IP;
  - authenticated requests: 60 per minute per user.
- API keys: one opaque key per client, stored hashed (SHA-256 or better), sent as `X-Api-Key`, revocable, with `last_used_at` recorded.
- Idempotency: any endpoint that creates money movement or irreversible side effects accepts `Idempotency-Key` (UUID v4, 24-hour TTL).
- Every endpoint is documented in OpenAPI with examples and error codes.

## 5. Security

- **Secrets** live in environment variables or a secret manager. Each secret has an owner. Secrets are never sent over chat. Rotation: database passwords every 3 months, signing keys every 6 months, encryption keys every 12 months, and immediately after any exposure.
- **Authentication:**
  - Sessions use httpOnly, Secure, SameSite cookies, and tokens are never stored in `localStorage`.
  - Logging out invalidates the session; changing a password invalidates all sessions.
  - Prefetch and other speculative requests (`Next-Router-Prefetch`, `Purpose: prefetch`) never refresh, reset, or clear the session or its cookies.
  - Public sign-up is closed unless the product needs it.
- **Authorization:**
  - Permissions are granular (`{resource}:{action}`), with no god role.
  - Check ownership on every by-ID endpoint, using the identity from the session and never the identity in the request. This prevents BOLA/IDOR.
  - Input DTOs are whitelists to prevent mass assignment.
- **Input and output:**
  - Use parameterized queries only.
  - Sanitize user HTML on write with an allowlist sanitizer before it is ever rendered.
  - Escape JSON-LD and any data embedded in `<script>`.
- **Masking identifiers** (national IDs, account and phone numbers, emails): reveal at most a quarter of the value at each end, and never more than 4 characters per end (16 digits: at most `3201********0001`; 8 characters: at most `12****78`). All masking goes through one shared helper per codebase; no ad-hoc slicing.
- **Uploads:**
  - Detect the type from magic bytes, never from the client's MIME type or filename.
  - Enforce the size limit in the app.
  - Store under a random UUID name with an extension derived from the detected type.
  - Keep buckets private and serve files through the app or short-lived signed URLs.
- **Headers:**
  - `Content-Security-Policy` (`default-src 'self'` and up);
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`;
  - `X-Content-Type-Options: nosniff`;
  - `X-Frame-Options: DENY` (or CSP `frame-ancestors 'none'`);
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - a `Permissions-Policy`;
  - CORS with an allowlist, never `*` on credentialed routes;
  - `Cache-Control: no-transform` on HTML served behind Cloudflare or another CDN, so features such as email obfuscation do not rewrite the markup.
- **Dependencies:**
  - Run a dependency audit in CI that fails on high or critical findings. Enable Dependabot or Renovate.
  - Apply minor and patch updates every 2 weeks. Apply majors after evaluating them.
  - Run gitleaks in CI.
  - On public repositories, enable CodeQL and secret scanning; both are free there.
- **Remediation SLA:** critical within 24 hours, high within 3 working days, medium within 2 weeks, low in the next cycle. Prefer upgrading the vulnerable package. Use an override only for transitive dependencies, and record it in the changelog.
- **Incidents:** P1 response in 15 minutes, P2 in 1 hour, P3 in 4 hours, P4 in 24 hours. For a breach: isolate (T+15m), notify internally (T+30m), assess (T+1h), contain (T+4h), notify affected users (T+24h), post-mortem (T+30d).
- **Verification:** run a vulnerability assessment every major release or every 6 months, and a penetration test yearly. Until a scan has actually run, the status is "unknown", not "secure".

## 6. Database (PostgreSQL)

The full rules, examples, monitoring queries, and the go-to-production checklist are in [stacks/postgres.md](stacks/postgres.md). The summary:

- **Table names depend on the owner. Ask first** whether the work is a PT APi project, unless the path or repository makes it obvious:
  - **PT APi company projects** (everything under `~/Project/APi/`): a prefix is MANDATORY, then plural snake_case. `tr_` reference/master data, `tt_` transactional data, `tj_` many-to-many junctions, `th_` immutable history, logs, and snapshots. No other prefix without an ADR.
  - **Personal projects:** prefixes are FORBIDDEN; plain plural snake_case.
- **Naming:** snake_case English identifiers and data values. Column suffixes `{entity}_id`, `is_`/`has_`/`can_`, `_at` (TIMESTAMPTZ), `_date`. Objects `idx_`, `uix_`, `uq_`, `fk_{table}_{column}`, `chk_`, `trg_`, `fn_`.
- **Types:** `BOOLEAN`, `TIMESTAMPTZ`, `JSONB`, `INET`, `NUMERIC(18,2)` for money. Statuses are `TEXT` + `CHECK` or a lookup table, never a new Postgres ENUM (ENUM values cannot be removed or renamed in place, and adding one cannot share a transaction with its use).
- **Standard columns:** `id`, `created_at`, `updated_at` (trigger) everywhere; business tables add `deleted_at`, `created_by`, `updated_by`; `is_active` only for an independent toggle.
- **Keys:** UUIDs for entities, never sequential IDs in public URLs. Every foreign key has an explicit `ON DELETE` and an index. No circular foreign keys.
- **Integrity:** `NOT NULL`, `CHECK`, and partial `UNIQUE` in the database, not only in the app.
- **Audit:** an append-only `audit_logs` table, plus trigger-fed row history where compliance needs it. History tables are immutable by trigger and by grants.
- **Access and data protection:** least-privilege app role, TLS, forced RLS on tenant tables (exceptions in an ADR). Sensitive PII is encrypted in the app with a keyed hash for lookups. No credentials in tables.
- **Performance:**
  - `EXPLAIN ANALYZE` every new query on a realistic dataset. Database targets: PK lookup < 5 ms, paginated list < 50 ms; a list endpoint end to end < 500 ms.
  - No N+1, including per tab and per list item. Load each aggregate once per request.
  - Compare and aggregate in SQL (`snapshot = $1::jsonb`), not by re-encoding large JSON in the app.
  - Keyset pagination and partial indexes on large tables.
- **Migrations:** timestamped, one change each, in a transaction, never edited after being applied, expand → backfill → constrain → contract, `CREATE INDEX CONCURRENTLY`, run by the pipeline before the release.
- **Backups:** daily `pg_dump -Fc` verified with `pg_restore -l`, 7 days kept, skipped with an alert when the disk is above 90%. With RLS, dump with a role that sees every tenant (or `--enable-row-security` plus the tenant setting), or the dump is silently incomplete. Production adds PITR with 30 days and a monthly restore test (RTO < 4 h, RPO < 1 h).

## 7. Frontend, performance, SEO, accessibility

- Render on the server by default. Use static generation or ISR for public pages. Load JavaScript only for interactive islands, and lazy-load rarely used components.
- Shape API responses so the client receives only the fields it renders.
- Images use the framework's image component (AVIF/WebP, `sizes`, `priority` only above the fold). Self-host fonts with `font-display: swap`.
- Third-party scripts (analytics, pixels, chat) load after interaction or when idle, never in the critical path.
- **Performance is a gate, not a goal.**
  - Budget: LCP < 2.5 s, INP < 200 ms, CLS < 0.1 at p75; Lighthouse accessibility, best practices, and SEO = 100; performance ≥ 90 (target 100) on mobile and desktop.
  - Keep the budget in `lighthouserc.json`, and enforce it with Lighthouse CI on every production deploy and on a daily schedule. Content edited through a CMS or AI agent changes pages without a deploy, so a push-only check misses those regressions.
- **Public pages are static or ISR.**
  - Never read cookies, headers, or the session in a public render path. Use the framework's draft or preview mode for previews.
  - Revalidate on every content write.
  - A public HTML response with `Cache-Control: no-store` is a bug.
- **AI-generated pages stay inside the budget by construction.**
  - Agents compose validated blocks; they never write raw HTML, CSS, or JS.
  - Blocks render on the server with no client JS above the fold.
  - Heavy media (video, Lottie, embeds) loads lazily after the largest contentful paint, with a static poster.
  - Before adding a new block or effect, measure it with Lighthouse on a page that uses it.
- A CDN never caches personalized or session pages. Cache keys for authorized data include the user.
- Responsive behavior comes from CSS, not from device-sniffing React branches.
- **Async state:** only the latest request may write state. Tag each load with a request id or abort the previous one, so a slower, superseded response never overwrites newer data. After a mutation, invalidate or refetch the query key that is active now, not one captured before the user changed filters or tabs.
- **URL state:** every menu and tab has its own URL. An unknown tab value falls back to the first valid tab. A deep link to a missing record shows a not-found state, never the list.
- **Never lose user input:**
  - A dialog or form with entered data asks before discarding it.
  - When `window.open` is blocked, show a message with a link; never navigate the current tab away from a filled form.
- **Accessibility:**
  - Every interactive element is reachable and operable by keyboard. Use real `<button>` and `<a>` elements; when a non-native element is unavoidable, give it `role`, `tabIndex`, and Enter/Space handlers as literal JSX attributes.
  - Form fields have labels and images have alt text.
  - Dialogs use `<dialog>` or an accessible primitive, close on Escape, and return focus.
  - Animations respect `prefers-reduced-motion`.
- **SEO and answer engines** (for public content):
  - canonical URLs, titles of at most 60 characters, and descriptions of at most 160;
  - Open Graph tags, a sitemap with last-modified dates, `robots.txt`, and JSON-LD;
  - `llms.txt` plus a clean Markdown copy of each article.

## 8. Testing and the quality bar

A change is **done** only when all of these hold:

1. Lint passes with **0 warnings**, the formatter's check passes, and the typecheck passes. Run them on the whole repository, not per package.
2. Unit tests pass. Every non-trivial parser, validator, or security path has at least one test that fails if the logic breaks. The coverage target is ≥ 70% for domain and service code.
3. Integration or e2e checks for the API and critical flows pass against a running instance.
4. The dependency audit shows no high or critical findings, and the secret scan is clean.
5. No source file exceeds 800 lines unless that is justified.
6. Behavior was observed in the real app (a browser or a real API call), not only inferred from types.
7. Docs, `.env.example`, `CHANGELOG.md`, and any affected ADR are updated.

**Measure, don't claim.** Keep a `docs/quality.md` table with the date, target, status, and the command that proves each line. "Not run yet" is a valid status; "passing" without a command is not.

**No false alarms.** A CI step may fail the build only if it can explain the failure in terms of the commit's changes.
- Network downloads retry (`curl --retry 5 --retry-delay 5 --connect-timeout 20`).
- A missing optional tool skips its step with a warning.
- Readiness checks poll inside a retry loop.

**Flaky tests are bugs.** Fix a flaky test at its root cause in the same work session. Re-run a red CI job at most once; a second red is a real failure. Tests never free a shared resource (port, file, database, temp directory) that parallel tests or processes could grab and reuse; simulate an outage by making the resource fail in place instead.

## 9. CI/CD and release

- **CI on every push and PR:**
  - install with a frozen lockfile;
  - lint, format check, typecheck, tests;
  - secret scan and dependency audit;
  - a build check.
- **CD proves the rollout:**
  - Embed the commit SHA in the build and report it from the health endpoint.
  - A deploy counts as successful only when production reports the new SHA. A green pipeline alone does not count.
- Use preview environments for every PR when the platform offers them.
- **Solo flow without PRs:** push to a `ci/**` branch first. When it is green, fast-forward `main` to it after checking that `main` is an ancestor (`git merge-base --is-ancestor main ci/x`); never force-push `main`; this verified fast-forward is the only direct push to `main`. Mirror to a second remote only after `main` is green there.
- Avoid peak-hour releases.
- **Rollback:**
  - Keep a plan that completes in under 2 minutes: the platform's instant rollback or the previous image tag.
  - Roll back within 30 minutes when the error rate rises above 5%, P95 latency exceeds twice the baseline, or users report broken core flows.
  - Pair database rollbacks with a forward fix or a down migration.
- Do not build on laptops when CI builds the app; verify locally with lint, typecheck, and tests.

## 10. Observability

- Each service has a dashboard for request rate, error rate, and P50/P95/P99 latency.
- **Alerts:**
  - error rate: warn above 1% over 5 minutes, critical above 5% over 2 minutes;
  - P99 latency: warn above 500 ms, critical above 2,000 ms;
  - database connections: warn above 80%, critical above 95%.
- Run an uptime monitor on public endpoints.
- Scheduled jobs have a dead-man's switch. A partial failure never exits with code 0.
- An alert is not done until its receiver (Telegram, email, pager) is configured and a test alert has arrived.
- **Logs survive redeploys:** ship container logs to a central store (for example Loki through Grafana Alloy). Cap local `json-file` logs with `max-size` and `max-file` so they cannot fill the disk.

## 11. Documentation

- `README.md`: what the project is, quick start, environment variables, scripts, deploy, and architecture overview. Keep it current in the same PR as the change.
- `AGENTS.md`: the rules for agents (from `templates/AGENTS.md`). `CLAUDE.md` imports it.
- `docs/adr/NNNN-title.md`: Context, Decision, and Consequences, written for every decision someone would otherwise have to ask the author about.
- `docs/quality.md`: the measured quality bar (§8).
- `CHANGELOG.md`, `SECURITY.md` (how to report a vulnerability), and `.env.example`.
- Review this standard every 6 months or after a major architecture change.

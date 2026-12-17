# Quality bar

Measured, not claimed. Each row lists the command that proves it. "Not run" is a valid status.

Last measured: YYYY-MM-DD

| Target                                         | Status | Evidence (command) |
| ---------------------------------------------- | ------ | ------------------ |
| Lint, 0 warnings                               |        |                    |
| Format check                                   |        |                    |
| Typecheck                                      |        |                    |
| Unit tests                                     |        |                    |
| API / e2e checks                               |        |                    |
| Dependency audit: no high/critical             |        |                    |
| Secret scan clean (git history)                |        |                    |
| No source file > 800 lines                     |        |                    |
| Health endpoint reports the running commit     |        |                    |
| Request ID in logs                             |        |                    |
| Performance budget (Lighthouse ≥ 95, CWV good) |        |                    |
| Vulnerability assessment / pentest             |        |                    |
| Backup restore tested in the last 30 days      |        |                    |

## Known gaps

| Gap | Risk | Plan |
| --- | ---- | ---- |

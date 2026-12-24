# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.0] - 2026-12-24

### Added

- `POST /s/{id}/send` accepts `typing: false` to send at once, for replies a person already typed. The default still shows "typing…".

### Changed

- The pause between two sends no longer delays the answer of the first one.
- Receipts are posted after one second instead of three (`RECEIPT_DELAY_MS` defaults to 1000).

## [0.4.0] - 2026-12-23

### Added

- Delivered, read and failed marks of sent messages are posted to `<webhookUrl>/receipts`. The message webhook is unchanged; clients without that path can answer 404.

## [0.3.0] - 2026-12-23

### Added

- `POST /s/{id}/send-file` sends photos, videos, audio and documents.
- `GET /s/{id}/media/{messageId}` returns a recently received file, and the webhook describes it in `file`.
- `POST /s/{id}/avatar` returns a customer's profile picture, cached for a day.

### Fixed

- Replies typed on the linked phone are now really forwarded with `fromMe: true`; 0.2.0 announced this but shipped without the code.
- Messages that arrived while the gateway was offline are forwarded after the reconnect instead of being dropped.
- Captions and files in disappearing messages and documents with a caption are recognised.

## [0.2.0] - 2026-12-17

### Added

- Replies the owner types on the linked phone are forwarded with `fromMe: true`, so a client can see that a person took over the chat; messages sent through `/send` are still never forwarded.

### Fixed

- `deploy/update.sh` takes a lock so overlapping cron runs never recreate the container at once, and never builds on the server.

## [0.1.0] - 2026-12-17

### Added

- Multi-session WhatsApp gateway on Baileys: admin API to create, list, delete sessions and rotate tokens; per-session status with QR code, send with typing indicator and per-number queue, logout.
- Webhook forwarding of one-to-one customer messages with retries and read receipts.
- Docker image (typecheck and tests in the build) and Compose file that binds to a LAN address for a TLS reverse proxy.
- Every tunable (port, limits, webhook timeout and retries, reconnect delay, typing pace, QR size, image) set through `.env` with validated defaults.
- CI (typecheck, tests, format, gitleaks, npm audit, image build), tag releases to GHCR, and pull-based deploys with `deploy/update.sh`.

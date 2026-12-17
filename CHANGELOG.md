# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

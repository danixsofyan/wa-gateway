# ADR-0001: Multi-session WhatsApp gateway on Baileys

- **Status:** accepted
- **Date:** 2026-12-17

## Context

Several shops need their customers' WhatsApp chats in their own admin panels, with replies and an
assistant, without paying a gateway like Fonnte per device. The official Cloud API charges per
conversation and needs a Meta business verification per shop. Vercel-style hosts cannot keep the
long-lived WhatsApp connection open.

## Decision

- One always-on Node 24 service links any number of WhatsApp numbers as linked devices with
  [Baileys](https://github.com/WhiskeySockets/Baileys) 7.2.3. No browser. The version was checked
  against the WhiskeySockets monorepo tag v7.2.3 (its `baileys-core` and `protococktail`
  dependencies are packages of that monorepo); dependencies are pinned with the lockfile.
- A session is `{ id, name, webhookUrl, webhookToken }` created through the admin API. The client
  token is shown once and stored as a SHA-256 hash; webhook tokens and WhatsApp keys stay in the
  data volume (`sessions.json` mode 600, `auth/<id>/`). Message text and numbers are never logged.
- Only one-to-one customer messages are forwarded (no groups, statuses or own messages), with
  retries; clients deduplicate on the WhatsApp message id. A forwarded message is marked read.
- Sends are queued per number with a typing indicator and a pause, so replies look human and never
  burst.
- The container listens on a LAN address only (`BIND_ADDRESS:HOST_PORT`) and a TLS reverse proxy
  publishes it. The first host, for testing, is an office LAN server behind the office Nginx Proxy
  Manager, hostname `wa.digi-x.store`.
- Releases are images on GHCR built from tags; hosts pull them on a timer (`deploy/update.sh`),
  so no CI job reaches into the host network and no deploy secret exists. The repository is
  public, so no self-hosted runner is attached to it.

## Consequences

- WhatsApp does not allow unofficial clients; a number can be banned, mainly for bulk messages to
  people who did not write first. Clients must only answer customers and never broadcast.
- When the gateway is down, messages wait on WhatsApp and arrive after the reconnect; sends fail
  with 503 until then.
- Losing the data volume means every number must scan a QR code again.
- Adding a client is an admin API call; there is no dashboard yet.

## Update 2026-12-23: files and profile pictures

- Files are sent as base64 JSON (`send-file`, at most `MAX_FILE_BYTES`) through the same per-number queue. Received files stay on WhatsApp; the gateway keeps only the message (the keys) in memory and downloads the file when the client asks, so no customer file is ever written to its disk. After a restart those ids are gone, so clients fetch right after the webhook.
- Profile pictures are asked from WhatsApp at most once a day per number to keep the traffic close to a normal device.
- Messages that waited while the gateway was offline arrive from Baileys as `append` and are forwarded; our own sends, also `append`, are not.

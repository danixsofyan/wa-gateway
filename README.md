# wa-gateway

Self-hosted WhatsApp gateway in the style of Fonnte: each client app links its own WhatsApp number
as a linked device (like WhatsApp Web, through [Baileys](https://github.com/WhiskeySockets/Baileys)),
receives its customers' messages on a webhook, and sends replies through one HTTP call. One gateway
serves many numbers; each session has its own token, webhook and keys.

Design and risks: [ADR 0001](docs/adr/0001-baileys-multi-session-gateway.md).

## API

Admin (`Authorization: Bearer ADMIN_TOKEN`):

| Method and path                   | Body / result                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /admin/sessions`             | `{ sessions: [{ id, name, webhookUrl, status, me }] }`                                         |
| `POST /admin/sessions`            | `{ id, name, webhookUrl, webhookToken }` returns `{ id, token }` once; `id` is `a-z0-9-`, 2–40 |
| `DELETE /admin/sessions/{id}`     | Unlinks the number, deletes its keys and the session                                           |
| `POST /admin/sessions/{id}/token` | Issues a new client token (the old one stops working)                                          |

Client (`Authorization: Bearer <session token>`):

| Method and path                 | Body / result                                                                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /s/{id}/status`            | `{ status: connecting \| qr \| open \| logged_out, qr: PNG data URL or null, me: number or null }`                                                        |
| `POST /s/{id}/send`             | `{ to: "6281…", text }` returns `{ id }`; 503 when not linked. Shows "typing…", one send at a time                                                        |
| `POST /s/{id}/send-file`        | `{ to, mimeType, name, caption?, data: base64 }` returns `{ id }`; at most `MAX_FILE_BYTES`. JPEG, PNG, MP4 and audio show inline, the rest is a document |
| `POST /s/{id}/avatar`           | `{ phone }` returns the profile picture; 404 when hidden or unset. Asked from WhatsApp once a day per number                                              |
| `GET /s/{id}/media/{messageId}` | The file of a recently received message; 404 after a restart or after `MEDIA_CACHE` newer files                                                           |
| `POST /s/{id}/logout`           | Unlinks the number; a new QR code follows                                                                                                                 |

Webhook (gateway to client, `Authorization: Bearer <webhookToken>`), one-to-one messages only:

```json
{
  "device": "6281…",
  "sender": "6282…",
  "name": "Rina",
  "message": "Halo",
  "id": "3EB0…",
  "timestamp": "1797500000",
  "media": false,
  "file": null,
  "fromMe": false
}
```

With a photo, video, audio, sticker or document, `media` is true and `file` is
`{ mimeType, fileName, size }`; fetch the bytes with `GET /s/{id}/media/{messageId}` right after the
webhook. The type and name come from the sender, so check them before you trust them.

`fromMe: true` marks a reply the owner typed on the linked phone (`sender` is then the customer);
messages sent through `/send` are never forwarded. Store each `id` once: the gateway retries for about 15 s when the webhook fails (5xx, 429, network).

Receipts go to `<webhookUrl>/receipts` with the same token, at most 100 per call:

```json
{ "receipts": [{ "id": "3EB0…", "status": "delivered" }] }
```

`status` is `delivered`, `read` or `failed` (WhatsApp refused the message after the send). Receipts
can repeat or arrive out of order, so never move a message back. `read` only arrives when the
customer has read receipts on. Clients that do not need receipts can answer 404. Receipts that wait
during a gateway restart are lost.

## Run

```sh
cp .env.example .env   # ADMIN_TOKEN, BIND_ADDRESS (LAN IP), HOST_PORT
docker compose up -d --build
docker compose logs -f gateway
```

Publish `http://BIND_ADDRESS:HOST_PORT` through a TLS reverse proxy (for example Nginx Proxy
Manager with Let's Encrypt and Force SSL).

## CI/CD

- `CI` runs on every push and pull request: typecheck, tests, format, gitleaks, `npm audit`, and
  the image build.
- Pushing a tag `vX.Y.Z` (after the CHANGELOG entry) publishes `ghcr.io/danixsofyan/wa-gateway`
  with tags `vX.Y.Z` and `latest`, and creates the GitHub release.
- Hosts deploy by pulling, so they need no inbound access and no token:
  `*/5 * * * * /path/to/wa-gateway/deploy/update.sh >> /path/to/wa-gateway/deploy.log 2>&1`.
  A host needs only `compose.yaml`, `.env` and `deploy/`; the image comes from GHCR.

Add a client, then show `GET /s/{id}/status` → `qr` to the number owner and scan it from WhatsApp ›
Linked devices. Local development without Docker:

```sh
npm ci
ADMIN_TOKEN=dev DATA_DIR=./data npm start
```

## Configuration

Everything is read from `.env`; `.env.example` lists every setting with its default. Only
`ADMIN_TOKEN` is required. Invalid values stop the gateway at start.

## Checks

`npm run typecheck`, `npm test`, `npm run format:check`. The Docker build runs the typecheck and
the tests too.

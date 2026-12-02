# Local runtime HTTP protocol · 0.0.1

This is the implemented development API, not the future public protocol.

Server binds only `127.0.0.1`, default port 4788. GET `/api/session` returns a local session token; POST requires JSON and `X-OWDT-Token`. Cross-origin mutation and unrecognized Host are rejected. The local identity selector is not authentication. All local users share local-owner access; do not expose the service publicly.

| Method | Path | Body / query |
|---|---|---|
| GET | `/api/session` | Local token, mode and warning |
| GET | `/api/map` | Versioned static map; ETag |
| GET | `/api/themes` | Theme packs |
| GET | `/api/dashboard?player=black-crab` | Strategic state and selected test player's data |
| GET | `/api/activity` | `before`, `limit`, `region`, `type`, `player` |
| POST | `/api/commands` | `commandId`, `type`, `args` |
| POST | `/api/battles` | `playerId`, `offerId`, `requestId` |
| POST | `/api/battles/:id/mock-run` | `playerId`, `outcome`: win/loss/draw |
| POST | `/api/battles/:id/abort` | `playerId` |
| POST | `/api/reset` | `{}`; replaces the local campaign |

Mock-run invokes a registered local Node child process with an argument vector, shell disabled, bounded timeout/output, and parses result JSON. The API does not provide arbitrary executable paths or accept a caller-provided reward or world delta.

Available command types: `world.pause`, `world.resume`, `world.advance` (local paused world), `contest.open`, `contest.adjust`, `contest.close`, `region.set_owner`, `mission.publish`, `mission.expire`, `order.publish`, `order.expire`, `news.publish`, `flag.set`, `campaign.finish`.

Example command for the UI console:

```json
{
  "type": "news.publish",
  "args": {
    "text": "HQ // All commanders stand by.",
    "textZh": "总部 // 全体指挥官保持待命。",
    "priority": "high"
  }
}
```

The UI adds a random commandId. Raw callers must supply one. Command IDs and claim request IDs are idempotent, with conflicting reuse rejected. An already settled battle cannot be overwritten with another outcome. Domain errors have `{error,message}` and HTTP 400, 403, 404, 409, 422 or 500. See the engine source for the exact initial command arguments and invariants.

Public protocol later requires genuine identity and role enforcement, authenticated battle tickets, trustworthy result evidence, separate cached public snapshots, individual private data, idempotency retention policy, and operational security review.

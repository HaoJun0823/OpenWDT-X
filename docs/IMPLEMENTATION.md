# Implementation baseline — v0.0.1

The original design drafts under `docs/design/` are retained as historical architecture proposals. This file and PROTOCOL.md describe actual behavior; when they conflict, the running prototype is authoritative for this version.

## Implemented
- Global geography-only map with 154 land-bearing sectors; no countries.
- Three initial fictional fronts, six faction-specific mission offers; a fourth front opens automatically after the primary contest resolves. Aegis and Vanguard are fictional.
- Per-player battle IDs, fixed mission templates, battle snapshot, personal reward, war contribution and order progress.
- One core engine for a local campaign; several demo identities can share it via HTTP. No public remote deployment.
- Limited command processor, event-triggered JSON rule groups, integer ticks, pause/resume/manual advance, no LLM.
- Event and settlement processing uses a cloned state transaction. Event rules are processed synchronously from a bounded queue inside that transaction; no separate worker. A rule error rejects the transaction. This simplifies consistency for the prototype; production may use durable asynchronous queues with explicit terminal-state guarantees.
- Atomic JSON file replacement, save restoration, append-only-in-state events, command deduplication, and ledger. Not a production database.
- Web commander interface, four theme palettes, two languages, map pan/zoom/filter, mission briefing and explicit mock battle outcomes, personal history, factual activity archive, news ticker and operator console.

## Deferred
- Real VERA20K/RA2/YR adapter. Verify actual installed version, supported game parameters, map and result interfaces. Do not assume a process exit code proves victory.
- Public identities, authentication, permissions, result trust, anti-abuse, aggregation, rate limiting, load tests, multi-process operation, database migration, production deployment.
- Real sea sectors, more natural geographic regions, other map packs, theme assets, squad, alliance and chat.

## Provisional decisions
- Native ES modules rather than Vue/TypeScript for the dependency-free bootstrap.
- Low-resolution geographic grid rather than political or terrain-derived regions; ocean not selectable.
- Synchronous bounded rule cascade and JSON saves for initial scale.
- Fixed demonstration player identities and selected mock outcomes, never treated as publicly trusted battles.
- Four original color palettes. Default visuals are a vector military terminal inspired by earlier approved concepts, not reproductions of existing games.
- Owner must select the software license and remote repository before public release.

## Verification
Run `npm test` and `npm run check`. Tests cover map validation, declarative start, independent shared-task claims, idempotency, stage transitions, stale battles, capture, permissions, clock, unattended completion, save restoration, invalid battles, archive filtering, actual mock subprocess, and HTTP local runtime/restart. The browser UI is a runnable prototype; direct Chromium loopback navigation was restricted in the development sandbox, so browser click-through verification must be repeated on the user's machine. No real game or public load testing has been performed.

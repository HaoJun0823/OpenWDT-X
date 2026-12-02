
# OpenWDT-X — Foundation v0.0.3

## 1. Scope

This release deliberately implements infrastructure, not new game balance.
Offline campaigns and future asynchronous PvE/PvP campaigns share the same
campaign core, data packs and settlement logic. No LLM dependency.

## 2. Identity boundary

The local runtime creates a persistent installation-scoped guest account in
`data/local-account.json`. This account identifier survives restarts. The
local development session still has local-owner privileges. The prototype
commander selector is a development tool; it is not an authentication or
account-switching mechanism.

Keep these concepts separate:

- Account: platform identity, stable internal account ID.
- External identity: `(providerId, verifiedSubject)`; future provider linkage.
- Session/principal: authentication state and authorized permissions.
- Campaign actor: campaign-specific commander, faction, personal progress;
  human or virtual. A virtual actor has no login account.

`packages/identity/identity.mjs` contains a provider registry and verification
interface. Guest is enabled locally. Bridge (third-party account federation)
and native (independent registration/login) are disabled placeholders.
A configured future provider must verify credentials on the server and return
its verified subject. It must not trust a client-supplied account ID or role.

Account linking, independent login, password storage, token exchange, account
recovery, online guest permissions and human-account-to-campaign membership
authorization are deliberately not implemented. Public deployment is unsafe
until the actual identity/session and authorization layer is implemented.

Future account linking must require explicit proof of ownership. Never merge
accounts merely because display names or email strings match.

## 3. Clock and settlement

`scenario.clock.mode` selects the policy:

- `action-driven`: default for the two shipped local campaigns. Each newly
  accepted human result (win, loss or draw) advances that actor's personal
  action cycle and, if the campaign is active and not paused, one world cycle.
  Duplicate settlement, claim, aborted attempt and expired attempt do not
  advance time. Virtual results do not automatically advance the world clock.
- `interval`: legacy elapsed-time tick policy retained for testing.
- `manual-window`: automatic time progression disabled. Placeholder for
  a future authoritative online window/threshold scheduler, not an online mode.

A paused campaign may still settle a valid result and increment personal
progress, but the world clock stays frozen. The local owner may explicitly
advance time using the development command console. A completed campaign
does not advance its world clock.

Each scenario actor has `actorKind: human | virtual`, defaulting to human for
legacy content. Both kinds use the same claim/settlement invariants and
idempotency. Human mock results enter `settle`; trusted internal simulation
results enter `settleSimulated`. HTTP does not expose virtual result
submission or virtual commander selection.

The virtual actor interface is tested; the shipped scenarios do not yet
schedule virtual companions. Population generation, task selection,
probability model, automatic replacement of missing human activity, aggregate
faction strength, contribution limits, and fairness rules remain design work.
The current scripted enemy pressure is not a population simulator.

Online campaigns must eventually aggregate accepted contributions in an
authoritative window or threshold-based transaction. They must not advance
everyone's personal progress whenever any one player completes a task.
The exact window, thresholds and participation policy remain undecided.

## 4. Localization

`content/locales/en.json` and `content/locales/zh-CN.json` are external
message catalogs. The web client detects Chinese or English at first launch
and remembers the explicit choice locally. English is the fallback.
`packages/i18n/catalog.mjs` provides translation, named parameter substitution,
record localization and validation. Locale packs currently contain UI and
bundled scenario message keys; static map/planet names retain their compatible
bilingual fields.

Use stable IDs for all rules, events, locations, accounts and factions.
Never derive a state ID from a localized label. Scenario records may supply
`nameKey`; news events may carry `messageKey` and primitive `params`, plus
fallback `text` and `textZh`. The event stores the key and arguments, allowing
the client to render news in its own language. Legacy bilingual names and
text remain supported.

`npm run check` validates catalog key parity, nonempty messages, parameter
parity and references in the installed campaign packs. Raw technical logs and
some development-only strings remain English; this is not a completed
translation for every future locale or arbitrary custom pack.

## 5. Installed content and saves

`content/campaigns.json` lists installed campaign presets and the default
preset. Each entry references a local map JSON and scenario JSON. Multiple
presets may reuse a map. The current trusted local loader is not a remote
mod marketplace, dependency resolver, or executable mod loader.

The existing Earth/Moon globe and mock adapter remain in use. The agreed
flat Geoscape view, hidden coded sectors, independent city/site layer, and
authored/procedural battlefield configuration are still pending implementation.
Preserve this direction when revising the map; no countries or sovereignty
model should be introduced.

Versioned v0.0.3 saves are separate from v0.0.2 saves. No automatic campaign
migration is provided. There is no real-game integration, public auth,
production database, real matchmaking or deployed PvE/PvP service.

## 6. Next work

1. Agree on the offline virtual population and scheduling semantics before
   fixing the balance formulas.
2. Implement flat Geoscape as the default overview, retaining the globe
   as an optional view and separating Site from Sector.
3. Verify a real adapter's launch, map selection/generation and result
   protocol. Do not invent capabilities.
4. Implement the first scenario and an end-to-end offline campaign.
5. Add an authoritative online contribution scheduler and account/session
   authorization before a public test.

## 7. Verification

The local Node test suite passes 22 tests, including six new foundation
tests; the HTTP regression additionally checks persistent guest identity,
provider availability, locale delivery and action-driven progression.
Content check passes for both shipped campaigns and 210 keys per locale.
A Chromium harness using a request bridge to the actual HTTP process
verified Chinese initialization, English switching, guest label, mock
settlement, personal cycle and world cycle. Direct localhost navigation
is blocked in the test environment; the normal launch path and GPU
rendering still require real-device validation.

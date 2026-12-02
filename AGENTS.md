# OpenWDT-X development constraints

- The approved product direction: dynamic shared campaign; external games perform tactical combat. No complex strategic AI and no required LLM.
- Region is the geographic unit; never introduce a Country object, real-world political boundaries or flags. Factions and owner IDs belong to a scenario, not the map.
- The map package is static geometry, names and links. Campaign control, contests and events are mutable state.
- Keep the HTTP backend light; no realtime unit sync, heavy 3D engine, or premature microservices.
- World changes go through the domain engine. Validate data, preserve unique battle IDs, idempotent results, contest identity, authority and rule bounds.
- Never trust public client reports. Mock outcomes are development-only, explicitly labeled. Never expose the current local demo as a public service.
- Rule execution is declarative: triggers, conditions, validated command types. No arbitrary shell, scripting, SQL, file or network execution via scenario data.
- UI: full world sandtable, top-left player, top-center order/menu, top-right operations, bottom-left command center, bottom-right searchable factual activity, bottom news. Offline has no chat. Theme tokens do not affect gameplay.
- Keep new features small and data driven. Update tests and implementation documentation; run `npm test` and `npm run check` before commits.
- Do not claim a real game integration, browser validation, deployment or scalability that has not been verified.

# G-M Stop importer: stops come from the Students tab (pickup address + pickup order)
Worker: sonnet (Codex out of quota until 2026-12-26)     Rule: Q2 (a wrong join tells the wrong family about the wrong stop)
Folder: .worktrees/G-M/projects/transport     Branch: agent/gps-pickup-order

## Context
G-G's `wide_route` layout in GpsStops.js assumed the route tab columns `Stop N` were numbered stops in driving order, joined to the Students tab by `Stop no.`. THAT IS FALSE: the columns are just a list of addresses in roughly student-list order. The transport office confirms: on the Students tab, `Stop no.` (under the `Morning` sub-header) is the ORDER in which the bus picks children up, and `Pick Up` is that child's own pickup address (free text). Real data traits (do not copy real rows into fixtures): stop numbers have gaps and go past 40; some are blank; siblings share one address and number; one number sometimes has two different addresses (neighbouring places); one address is sometimes typed with tiny differences; some students are on routes with no active trip.

## Task
1. `wide_route` layout: build stops, trip stops and student stops from the Students tab only. The route tab is no longer read or required for this layout (`stop_import_students_tab` is now required; if blank return a clear message). Stop identity stays the normalised name (reuse gpsNormStopName_ / gpsCleanText_).
2. Per trip (route + MORNING_PICKUP, from Transport_Trips as before): distinct stops ordered by `Stop no.`, ties by first appearance. Trip-stop `sequence` = consecutive 1..n in that order (the planner refuses two stops with one sequence). Same address with different numbers: one stop, smallest number, report it. Each student with a valid admission number, number and address gets a student stop (notify = No as before). Existing rows are never changed; keep gpsPlanStopImport_ semantics (on a re-run, a sequence clash is reported, not forced). If a stop could not be put on a trip, do not leave that silent: report it.
3. Not imported, and reported: blank/non-integer stop number, blank Pick Up, bad admission number. Students on routes with NO active trip must be summarised as ONE line per route with a count (not one line per student), and their stops are not imported. Row numbers in reasons must be the sheet row. Put the few actionable problems BEFORE the route summaries. Never include student names; do not echo addresses in reasons (row and admission number only).
4. Afternoon note stays. The `long` layout must not change. Update GpsStopsPage.html wording if it mentions the route tab, and the PROJECT.md stop-import section (say which Settings are now unused by wide_route).
## Acceptance checks
`cd projects/transport && node --test test/` all pass. Replace the wrong-join tests with invented fixtures covering every rule above, including: numbers with gaps; two addresses on one number; siblings; same address with two numbers; blank number; route without a trip gives one summary line; second run creates no duplicates; dry run writes nothing.
## Out of scope
Afternoon/evening, geocoding, deployment, clasp push, git push.

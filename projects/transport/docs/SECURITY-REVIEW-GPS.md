# Security review: Transport GPS system (PRD rev 4, T27, Gate 2)

**Ticket:** G-J. **Branch:** `agent/gps-security-review`, based on `main` at `a4d341f`.
**Reviewer:** Claude (Sonnet 5.5), written review for Dan. **Date of review:** 2026-12-15.
**Method:** read-only review of source, manifests, tests and docs. Nothing was run against Google or Cloudflare. The transport unit tests (`node --test test/` in `projects/transport`) were run and pass (131 of 131); they use stubs and prove nothing about the Apps Script runtime. No code was changed. Every fix below is a recommendation only.
**Stance:** this review looks for ways the system fails. A "pass" below means the code reads correctly, not that it has run.

**Scope read:** `projects/transport/` (`GpsEvents.js`, `GpsAuth.js`, `GpsEndpoints.js`, `GpsStops.js`, `GpsWorker.js`, `GpsSetup.js`, `GpsDaily.js`, `GpsWatchdog.js`, `Code.js`, `Data.js`/`Admin.js` function list, `GpsLive.html`, `GpsStopsPage.html`, `GpsTokenDialog.html`, `appsscript.json`, `PROJECT.md`, `docs/PRD-rev4.md` T27, R14, R18, R41, R42, R43, sections 6.5 and 9, `docs/OPS-GPS.md`); `projects/transport-gcm-feeder/` (`FeedLogic.js`, `Feed.js`, `appsscript.json`, `README.md`); `docs/rfcs/RFC-GPS-5` and `RFC-GPS-6` (RFC-GPS-1 to 4 were not read line by line; they are schema, triggers, ops alerts and shared infrastructure and nothing here depended on them); the Worker repo `christwood-transport-gps` (`docs/DELIVERY-CONTRACT.md`, `src/index.mjs`, `auth.mjs`, `readapi.mjs`, `delivery.mjs`, `ingest.mjs`, `ratelimit.mjs`, `alerts.mjs`, `wrangler.toml`, `test/secrets.test.mjs`).

## 0. Summary

| Severity | Count |
|---|---|
| High | 1 |
| Medium | 14 |
| Low | 17 |
| None (checked, passes) | 4 groups (A-7, C-7, D-6, E-6) |

**Recommendation to Dan (not a sign-off):** do not sign Gate 2 until C-1 (feeder isolation) is checked by a person, B-5 (the sign-in spike, T26) has run, B-3 (stored script injection on the live map) is fixed or knowingly accepted, and E-1 (workbook sharing list) has been reviewed. Everything else can be accepted with a date.

**Top three:** C-1, B-5, B-3 (details in each section).

Status values used: `open` (needs a fix or a decision), `human check` (only a person with the right access can settle it), `accepted-in-PRD` (the PRD already names it), `pass`.

---

## (a) The public `doPost` (stop-event intake)

What was checked: `GpsEvents.js:28-53` (constants), `:58-82` (verify), `:88-140` (schema), `:218-263` (fan-out), `:322-379` (handler and `doPost`), against `christwood-transport-gps/docs/DELIVERY-CONTRACT.md` and `src/delivery.mjs:18-23` (signer).

What holds up, read from the code:
- Order is right: key present, body present, size cap, timestamp format, 5-minute window, signature shape, then the HMAC (`GpsEvents.js:71-82`). Nothing reads a sheet and no lock is taken before the signature passes (`:328-339`).
- Constant-time compare over the longer length (`:58-64`). The HMAC is over `${ts}.${body}` and the Worker signs the same string with the key as UTF-8 text (`delivery.mjs:18-23`), so both sides agree on the key encoding.
- Strict schema: unknown field at any level rejects the whole batch, any key containing "admission" rejects, 50 events, 100,000 characters, id and date regexes, `event_key` must equal `trip_run_id|stop_id|event_type` (`:88-140`).
- Every failure path returns `{ok:false}` with no reason, including exceptions (`:371-378`). Log lines carry a fixed reason or the first 120 characters of an error message, never the body, signature or key (`:329`, `:337`, `:376`).
- Replays are harmless: rows dedupe on `trip_run_id|admission|event_type` and the whole batch is skipped on a repeat signature for 10 minutes (`:331-334`, `:359`). The cache entry is written only after the sheet write (`:359`).
- The write is one `setValues` under the script lock, flushed before the answer (`:292-301`, `:350-359`).

| ID | Severity | Finding | What was checked | Recommended fix | Status |
|---|---|---|---|---|---|
| A-1 | Medium | One static HMAC key, no key id, no rotation procedure. The same value sits in the Worker secret and in the Script Properties of the public project (readable by every script editor). Anyone holding it can post valid batches. Failure case: a former editor keeps the key and forges `bus_reached_school` for any trip today; in `live` mode that becomes real messages to families, bounded only by the feed guard and the 300-row daily cap. | `GpsEvents.js:28`, `:71-82`; `OPS-GPS.md:19-20`; `PROJECT.md:127` | Write a rotation runbook. Make `doPost` accept two keys (`GPS_EVENT_HMAC_KEY` and `..._NEXT`) so rotation needs no downtime. Rotate at the end of the pilot and whenever a script editor leaves. Keep `live` off until the runbook exists. | open |
| A-2 | Medium | The endpoint is public and Apps Script has no rate limit. Any anonymous caller can fire executions at `doPost` (each one costs a Properties read at least). This shares the project's quotas and the 30-simultaneous-executions limit with the driver app on the same deployment. Failure case: a scripted flood during morning fuel entries makes the driver app return "service unavailable". | `GpsEvents.js:371-379`; `appsscript.json:17-20` (one deployment, anonymous) | Nothing in Apps Script can rate limit. Treat the `/exec` URL as semi-secret (it is partly written in `PROJECT.md:46`, so do not publish it further). Consider moving `doPost` to its own small anonymous project so a flood cannot touch the driver app. Watch the executions dashboard in the first week. | open |
| A-3 | Low | A validly signed event is not bound to the server clock. `event_ts` only has to exceed 1e11 and `expires_at` only has to be within one hour after `event_ts` (`:109-112`). `trip_run_id` date must equal `service_date` but not today. A signed batch with `event_ts` ten years ahead creates `pending_feed` rows that do not expire. The feeder later insists the run is today's (`FeedLogic.js:286`), so the damage is limited, but the transport log keeps junk and the fan-out compares expiry only against `now` (`GpsEvents.js:243`). | `GpsEvents.js:105-112`, `:243` | Reject `event_ts` more than a few minutes ahead of `now` or more than the Worker's TTL behind it; reject `service_date` other than today or yesterday (IST). Needs the key to exploit, hence Low. | open |
| A-4 | Low | The contract and the code disagree on the Script Property name. The contract's GAS sketch reads `GAS_EVENT_HMAC_KEY`; the code reads `GPS_EVENT_HMAC_KEY`. `OPS-GPS.md:20` and `PROJECT.md:127` give the code's name. Failure case: someone follows the contract, sets the wrong name, and every batch fails closed (`no_key`). Safe, but a silent intake outage until the Worker's outbox-age alert fires. | `DELIVERY-CONTRACT.md` (GAS sketch), `GpsEvents.js:28` | Fix the contract text to `GPS_EVENT_HMAC_KEY`, or add a startup check in `menuValidateGps` that the property exists. | open |
| A-5 | Low | A rejected request leaves only a `Logger.log` line. No counter, no alert. Forgery attempts or a mis-set key are visible only in the Apps Script executions log, which nobody watches. | `GpsEvents.js:329`, `:337` | Count rejects by reason in a Script Property per day and let the watchdog report a spike. | open |
| A-6 | Low | `ts` and `sig` travel in the query string. Google's front end and any intermediary can log them. A captured pair is useful for 5 minutes and only for that exact body, and the effect of a replay is nil (A-7), so this is a residue. | `DELIVERY-CONTRACT.md` Request section; `delivery.mjs:122-123` | Accept as is. Do not copy full `/exec` URLs into tickets or chat. | accepted-in-PRD |
| A-7 | None | Replay window (5 min, both directions), size cap, schema strictness, constant-time compare, opaque errors, idempotent writes, no admission number in the request or the response. | as above | none | pass |

Note for completeness: the contract says an invalid signature should return HTTP 401; Apps Script cannot set a status, so `doPost` answers 200 with `{ok:false}`. The Worker treats anything other than `ok:true` as a failure and retries (`delivery.mjs:132-136`), so there is no safety effect.

---

## (b) The R41 identity check on every GPS server function

What was checked: every top-level function in `Gps*.js` and the other project files whose name does not end in `_` (those are the ones `google.script.run` can call from any page of the anonymous deployment). Identity comes only from `Session.getActiveUser().getEmail()` (`GpsAuth.js:64-70`); `gpsRequire_` takes no token and no address (`:106-116`); it fails closed on an unreadable `GPS_Access` tab (`:110-114`) and on an unknown role (`:37-38`); `GPS_Access` is cached 60 seconds, active rows only (`:77-98`).

### Inventory of GPS functions callable from the web

| Function | File:line | Calls `gpsRequire_` first? | Role |
|---|---|---|---|
| `getGpsLive` | `GpsEndpoints.js:295-296` via `gpsOpenView_` (`:282`) | Yes, before any config, Worker or sheet read | view |
| `getGpsTrack` | `GpsEndpoints.js:342-346` via `gpsOpenView_` | Yes (the view key is built from validated or `?` values first, no data read) | view |
| `getGpsDaily` | `GpsEndpoints.js:376-379` via `gpsOpenView_` | Yes | view |
| `getNotifyLog` | `GpsEndpoints.js:400-403` via `gpsOpenView_` | Yes | manage |
| `gpsPushConfig` | `GpsEndpoints.js:417-418` | Yes | manage |
| `gpsIssueToken` | `GpsEndpoints.js:424-425` | Yes | manage |
| `gpsRevokeToken` | `GpsEndpoints.js:430-431` | Yes | manage |
| `getGpsStops` | `GpsStops.js:620-621` | Yes | manage |
| `gpsMarkStop` | `GpsStops.js:691-692` | Yes | manage |
| `gpsTapStop` | `GpsStops.js:712-713` | Yes | manage |
| `getGpsDwell` | `GpsStops.js:725-726` | Yes | manage |
| `gpsSaveDwellDraft` | `GpsStops.js:749-750` | Yes | manage |
| `gpsImportStops` | `GpsStops.js:829-830` | Yes | manage |
| Menu twins `menuPushGpsConfig`, `menuIssueGpsToken`, `menuRevokeGpsToken` | `GpsWorker.js:397-429` | Yes, via `gpsMenuGuard_` (`:391-395`) before the prompt | manage |
| `menuPullGpsDaily`, `menuCheckGpsNow`, `installGpsTriggers` | `GpsDaily.js:147`, `GpsWatchdog.js:269`, `:301` | Yes, via `gpsMenuGuard_` | manage |
| `menuValidateGps` | `GpsSetup.js:562` | **No** (reads four tabs, shows an alert; outside the Sheet UI `getUi()` throws, so a web caller learns nothing) | none |
| `doPost` | `GpsEvents.js:371` | Not applicable: HMAC (section a) | signature |

The unit tests exercise anonymous, PIN-token-only, unlisted, inactive and view-for-manage refusals for the endpoint functions (`test/gps-endpoints.test.js:113-135`) and a "non-manage refuses and writes nothing" test for the stop functions (`test/gps-stops.test.js:64`). There is no structural test that fails when a new public function is added without `gpsRequire_`.

### Public global functions that are not behind `gpsRequire_`

These can be called by anyone from the anonymous deployment: `setupGpsTabs` (`GpsSetup.js:370`), `gpsDailyPull` (`GpsDaily.js:113`), `gpsWatchdog` (`GpsWatchdog.js:260`), `menuValidateGps` (`GpsSetup.js:562`), and from the pre-GPS app `setupWorkbook`, `installTriggers`, `morningChecks`, `weeklyDigest`, `monthlyReport`, `nightlyBackup`, `rebuildAnalytics`, `showWebAppLink`, `menuFuelReportLastMonth` (`Setup.js:167`, `Triggers.js:14`, `Reports.js:13`, `:244`, `:329`, `:376`, `Analytics.js:172`, `Code.js:70`, `:101`).

| ID | Severity | Finding | What was checked | Recommended fix | Status |
|---|---|---|---|---|---|
| B-1 | Medium | R14 guards the GPS data functions but not the setup and job functions beside them. An anonymous caller can run `setupGpsTabs` (adds tabs, touches protections as the deploying account), `gpsDailyPull` (a Worker call plus a sheet write per call, using the read secret), `gpsWatchdog` (can post Ops Alerts), and, from the older code, `weeklyDigest` and `monthlyReport` (send mail as automations@), `nightlyBackup` (Drive copies) and `setupWorkbook`. Failure case: a script in a browser console loops `google.script.run.weeklyDigest()` and fills the alert mailbox and the daily mail quota; or loops `gpsDailyPull` and exhausts Worker or UrlFetch quota. None returns GPS data, so R14's data goal holds; this is an abuse and availability hole. | `grep` of top-level `function` names without a trailing `_`; `GpsDaily.js:113-116`, `GpsSetup.js:370-372`, `GpsWatchdog.js:260-267` | Rename the trigger and setup entry points to end in `_` and expose them to the Sheet menu and triggers through thin wrappers that call `gpsRequire_('manage')` (menus) or check for an empty `getActiveUser()` (triggers). Delete `gpsDailyPull` if nothing calls it (the code search finds no caller). Add a test that lists every non-underscore global and asserts each is on an allow-list. | open |
| B-2 | Medium | The `view` role can read stop coordinates and names. `getGpsTrack` returns `stops` with `lat`, `lon`, `radius_m` and `stop_name` for the vehicle (`GpsEndpoints.js:354-371`) and `getGpsLive` returns `next_stop` names (`:315-328`). RFC-GPS-5's G-F amendment says "A `view` role cannot read stop coordinates". PRD section 9 calls a doorstep stop effectively a home address. Failure case: a front-office viewer account, deliberately given only `view`, reads every doorstep coordinate of a route. | `GpsEndpoints.js:354-371`; `RFC-GPS-5` section "G-F amendment"; `PRD-rev4.md:610` | Decide which is intended. If the RFC is right, return only school and non-doorstep stops (or none) to `view`, or round the coordinates. If the code is right, correct the RFC and PRD section 9 and say so in the Gate 2 decision. | open (decision for Dan) |
| B-3 | Medium | Stored script injection on the live map. `GpsLive.html:214-215` calls `.bindTooltip(s.stop_name)` with a string. Leaflet renders a string tooltip as HTML. `stop_name` comes from `Transport_Stops`, which any workbook editor can type into, and the importer's `gpsCleanText_` strips control characters and a leading `=+-@` but not `<` (`GpsStops.js:53-57`). Failure case: an editor who is not on `GPS_Access` sets a stop name to an `<img onerror=...>` payload; the next `manage` person who opens a bus track runs it inside the app's page, where `google.script.run` can call `gpsIssueToken`, `gpsPushConfig`, `gpsRevokeToken` and `gpsTapStop` as that person. | `GpsLive.html:213-215`; `GpsStops.js:53-57`; all other dynamic text in both pages uses `textContent` (`GpsLive.html:104`, `GpsStopsPage.html:122`), and the bus marker passes a DOM element (`GpsLive.html:131-132`), so this is the one hole | Build the tooltip from a DOM element: `var t = document.createElement('div'); t.textContent = s.stop_name; ...bindTooltip(t)`. Also have `getGpsTrack` clamp and strip `<>&"` from `stop_name`. Add a test that no `bindTooltip`, `bindPopup` or `innerHTML` receives a string from the server. | fixed on branch `release/transport-complete` (G-L): `GpsLive.html` passes a DOM text element to `bindTooltip`; no other Gps page had the hole. The `getGpsTrack` clamp and the no-string test were not done. |
| B-4 | Medium | Third-party scripts without integrity pins run in pages that hold a manage session. `GpsLive.html:93`, `GpsStopsPage.html:112` load Leaflet 1.9.4 and `GpsTokenDialog.html:44` loads `qrcodejs` 1.0.0 (unmaintained since 2012) from cdnjs, with no `integrity` attribute. The token dialog holds the plaintext device link in the same page (`GpsTokenDialog.html:32`). Failure case: a poisoned cdnjs file reads the link or calls `google.script.run` as the signed-in manager. | `GpsLive.html:93`, `GpsStopsPage.html:112`, `GpsTokenDialog.html:44-46` | Add `integrity` and `crossorigin="anonymous"` to the Leaflet tags. For the token dialog, inline a small vetted QR encoder instead of fetching one. | open |
| B-5 | Medium | The whole R41 design depends on one runtime behaviour nobody has observed: that `Session.getActiveUser().getEmail()` returns the viewer's address in a domain-restricted deployment that executes as the deploying account. RFC-GPS-5 records that the T26 spike was never run and that the execute-as setting is undecided ("accessing user" needs every viewer to have Sheet access, which defeats the role split). Failure modes: (1) it returns blank, so nobody can see the map (fails closed, the pilot stalls); (2) the team switches to "execute as accessing user" to make it work, which gives every viewer direct Sheet access to coordinates and student stops, defeating R41 by another route. | `GpsAuth.js:64-70`; `RFC-GPS-5` "What the code cannot show" and "Risk to settle before the pilot"; `PRD-rev4.md:239` | Run the T26 spike with a listed `view` account, a listed `manage` account, an unlisted same-domain account and an outside account, in the deploying-account variant first. Record results in `PROJECT.md`. Do not choose "accessing user". | human check (cannot be verified without the runtime) |
| B-6 | Low | The privileged actions are not recorded per person in `GPS_Access_Log`. `gpsPushConfig` writes nothing with the caller's address (only `GPS_CONFIG_LAST_PUSH` with a hash and time, `GpsWorker.js:298-300`). Issue and revoke store `edited_by` on the device row (`:363`, `:381`), which any editor can overwrite. Stop saves and imports do write an audit row first (`GpsStops.js:652+`). Failure case: a config push that wipes a trip is attributable only to "someone with manage". | `GpsWorker.js:287-305`, `:338-386`; `GpsEndpoints.js:417-434` | Call `gpsLogAccess_(auth.email, 'config_push' | 'token_issue:<id>' | 'token_revoke:<id>')` in the three endpoints and refuse if it cannot be written, as the stop functions do. | open |
| B-7 | Low | R18 says every view is recorded; the code records one row per viewer per view per 5 minutes (`GpsEndpoints.js:35`, `:269-275`). A second look at the same track inside 5 minutes is not logged. Failure case: a viewer opens, closes and reopens a track repeatedly; the log shows one view. | `GpsEndpoints.js:269-275` | Either state the 5-minute rule in PRD R18 (the test says "2 rows") or log every non-refresh view. | open |
| B-8 | Low | A deactivated person keeps access for up to 60 seconds plus the cache write time (`GpsAuth.js:16`, `:96`). This matches the PRD's 60 s, so it is noted only. | `GpsAuth.js:14-16` | None. | accepted-in-PRD |

---

## (c) The feeder and the feed guard (R42, R43)

What was checked: `projects/transport-gcm-feeder/appsscript.json`, `FeedLogic.js:258-322` (row guard), `:336-355` (caps), `:370-420` (outbox and assertions), `:448-` (plan), `Feed.js:214-330` (run), and a search for any path from `projects/transport` to the GCM control sheet.

Confirmed from the files:
- The feeder manifest has no `webapp` block, and `Feed.js` and `FeedLogic.js` contain no `doGet` or `doPost` (search returned nothing). It is not exposed as a web app by its own files.
- The project id written to OUTBOX is the constant `cw-bus-notify` (`FeedLogic.js:21`, `:384`, `:398`), not read from the sheet. A Settings value that differs blocks feeding (`FeedLogic.js:458-462`, `Feed.js:251`, `:274-276`).
- The OUTBOX headers are checked against the library's before any write; the append is one `setValues` below existing rows and never edits a row (`Feed.js:159-165`, `FeedLogic.js:407-413`).
- The guard covers every rule of R43: expiry, enabled type with a template (school events only), session for type, admission form `C0nnnn`, key and event id consistent with the columns, run is today's for an active known trip with that trip's own session, mode unchanged, active `notify=Yes` student row (and `gcm_reachable` for live), allow-listed values with URL refusal, send window, duplicate key (`FeedLogic.js:258-322`). Permanent failures are checked before waiting ones.
- Two caps; a broken cap queues nothing, sets a tripped property and alerts; only a person resets it (`FeedLogic.js:336-355`, `Feed.js:316-319`, `:454-462`).
- Live needs both `parent_notify_mode = live` and the feeder's own `FEED_LIVE_ALLOWED` (`FeedLogic.js:316`).
- Log first, then append: a crash between the two leaves `queued_gcm` rows that reconcile reports as missing, never a double send (`Feed.js:297-299`).
- Nothing in `projects/transport` opens the GCM control sheet. The only `openById` in the transport project is for the school stop sheet (`GpsStops.js:767`), and the only mention of OUTBOX is a watchdog age threshold (`GpsWatchdog.js:27`, `:95`).

| ID | Severity | Finding | What was checked | Recommended fix | Status |
|---|---|---|---|---|---|
| C-1 | High | **R42 is a claim about account sharing that nothing here proves, and the estate's own rule points the other way.** `PROJECT.md:43` says the transport web app runs as `automations@christwood.edu.in`, "the account every app must run as; the deploy job refuses any other". R42 needs the feeder to run as a different account that is on GCM's access list, while the web app's account has no access at all (PRD R42, Q17). If GCM's control sheet is owned by or shared with `automations@` (likely, because GCM is also an estate app), the public anonymous app's account can edit the sheet that can message every family from `askus@`. The code has no path to it today (see above), but a script editor, a future change, or B-3-style injection would. Failure case: R42 is signed off from the PRD text, the feeder is created under a person's account, and `automations@` still has edit access to the control sheet. | `PROJECT.md:43`; `PRD-rev4.md:499-505`, `:405`; `README.md` of the feeder ("Who runs it"); no sharing data is in the repo | A person opens the control sheet's Share dialog and lists every account and group with access, including groups and the "anyone in domain" setting; write the list into the Gate 3a record. Create a dedicated feeder account (not `automations@`) or get an explicit exception to the "every app runs as automations@" rule from Dan, in writing. If `automations@` has access, remove it before Gate 3a. | human check (cannot be verified from the repo) |
| C-2 | Medium | A setting chooses which spreadsheet the public app's account opens. `gpsOpenImportSource_` calls `SpreadsheetApp.openById(<Settings stop_import_sheet_id>)` (`GpsStops.js:763-768`). The value is any sheet ID that matches a shape regex, editable by any workbook editor. The account holds the broad `spreadsheets` and `drive` scopes (`appsscript.json:6-16`). Failure case: if `automations@` can open the GCM control sheet (C-1), an editor sets that ID, a manager runs the import in `wide_route` layout with a tab name of an existing GCM tab, and parts of ROSTER are copied into `Student_Trip_Stops` or shown in the import report. | `GpsStops.js:763-768`, `:784-802`; `GpsSetup.js` Settings seed row `stop_import_sheet_id` | Keep the allowed source ID in a Script Property that only an editor sets, or compare it to a short list there. Do not let a sheet cell pick it. Remove the `drive` scope if nothing needs it. | open |
| C-3 | Medium | The feeder's memory lives in a sheet that others can edit. Dedupe (`taken`), the per-run cap and the daily cap are computed from `Parent_Notify_Log` rows (`FeedLogic.js:488-497`; `Feed.js:245-251`). Anyone with edit access to the workbook can clear `gcm_queued_at` (resets both caps) or set a `queued_gcm` row back to `pending_feed` (the key is no longer in `taken`, so the row is fed again). GCM's own 2-day hash dedupe still blocks a byte-identical resend in `live`, which limits repeats to rows with a new date or time, but nothing blocks the cap reset. Failure case: an editor, or a corrupted paste, zeroes `gcm_queued_at` and the 300-row cap no longer stops a runaway day. | `FeedLogic.js:488-497` (taken, queuedByRun, queuedToday), `Feed.js:245-251` | Keep `{date, count, per-run counts}` in the feeder's Script Properties as well, and trip if the sheet shows fewer queued rows than the property says. Protect the feeder-owned columns of the log (`status`, `gcm_*`) for everyone except the feeder's account. | open |
| C-4 | Low | Broad scopes on the feeder: `spreadsheets` (every sheet its account can reach) and `send_mail` (`appsscript.json:6-10`). The `spreadsheets.currentonly` scope is not an option for a standalone project that opens by ID. The blast radius is whatever the feeder's account is shared on. | `appsscript.json` | Use a feeder account that is shared on exactly three files: the transport workbook, the control sheet, and nothing else. | open |
| C-5 | Low | The heartbeat the watchdog trusts is a cell in the transport `Settings` tab, and `alert_email` (the fallback recipient) is a Settings cell too (`Feed.js:167-181`, `GpsWatchdog.js:179`). An editor can fake a fresh heartbeat over a dead feeder, or redirect fallback alert mail. Alert texts carry no student data. | `Feed.js:167-181`; `GpsWatchdog.js:176-183` | Protect those two Settings rows (owner only), as `GPS_Access` is. | open |
| C-6 | Low | `menuResetFeedGuard` clears the tripped flag for whoever can run the feeder's editor menu; it names the person in the Ops post only when the guard was actually tripped, and the name comes from `getActiveUser`, which may be blank in a standalone project (`Feed.js:454-462`). | `Feed.js:454-462` | Record the reset with the effective user and time in a Script Property. | open |
| C-7 | None | No web entry point, constant project, no free text to templates, caps, expiry, header check, row assertions, log-before-append. | as above | none | pass |

On "can the public web app's account reach the GCM control sheet": **the code of the public app has no path to it** (search for `openById`, `GCM_CONTROL`, `OUTBOX` in `projects/transport/*.js`: only C-2's setting-driven open and a watchdog constant). **Whether the account can is an access-list fact this review could not read**: see C-1.

---

## (d) The Worker's secrets and token handling

What was checked: `src/auth.mjs:21-103`, `src/index.mjs:36-67`, `src/readapi.mjs` (all routes), `src/delivery.mjs`, `src/ingest.mjs`, `src/ratelimit.mjs`, `wrangler.toml`, `test/secrets.test.mjs`, git history of the Worker repo (6 commits) for committed secret-shaped strings.

Holds up:
- Device tokens are 192-bit random (`auth.mjs:40-46`), stored only as SHA-256 (`:67-86`), compared constant-time after hashing (`:21-37`), shown once (`index.mjs:48-51`), and a reissue replaces the hash so the old token fails at once (`auth.mjs:67`). Revoked devices are not reactivated by a config push (`readapi.mjs` `applyConfig`).
- Read and config secrets are checked by hashing both sides first, so length does not leak (`auth.mjs:48-52`). Admin and read routes are POST-only and GET-only respectively. The pre-auth 4 KB size cap refuses oversize bodies before any lookup (`index.mjs:61`).
- The Worker logs error names only, never a path or URL (`index.mjs:93`, `:101`, `ingest.mjs:145`, `delivery.mjs`).
- `wrangler.toml` holds no secret values, `.dev.vars` is git-ignored, and the repository test scans for long hex literals (`secrets.test.mjs`). A search of the Worker's git history for secret-shaped assignments found only a clearly fake test value. The transport and feeder folders contain no long hex strings or webhook URLs.
- Outbound alert and delivery calls are https only (`delivery.mjs:86-88`).

| ID | Severity | Finding | What was checked | Recommended fix | Status |
|---|---|---|---|---|---|
| D-1 | Medium | The secrets are two static shared strings kept in the Script Properties of the public project, with no stated entropy, owner or rotation. `CONFIG_SECRET` is powerful: it can mint a token for any `device_id` and attach it to any `vehicle_id` (`index.mjs:40-50`, `auth.mjs:67-86`), push config (stops, trips, devices) and trigger the cron (`readapi.mjs` `adminRunCron`). Failure case: a leaked `CONFIG_SECRET` lets someone register a fake phone on bus V003 and feed it positions; the trip engine then fires "left school" events that flow through `doPost` to parents. `READ_SECRET` leaks every position, every track (up to 20,000 points a day per bus, `readapi.mjs:64`) and the events list. | `auth.mjs:48-86`, `index.mjs:36-51`, `readapi.mjs:58-66`, `:176-230`; `GpsWorker.js:20-23`, `:216` | Generate both with 32 random bytes (state this in `OPS-GPS.md`); document rotation (set the Worker secret and the Script Property together, then test); rotate at the end of the pilot and when a script editor leaves; consider a separate secret for token minting; add a Cloudflare rate-limit rule on `/v1/admin/*`. | open |
| D-2 | Medium | The device token is in the URL path (`/v1/osmand/<token>`), and there is no expiry. It appears in the Traccar app's config, in any proxy or Cloudflare analytics that records paths, and in `console` output if anyone adds URL logging. The code avoids logging it (`index.mjs:1-2`) but Cloudflare platform logging (Logpush, Workers trace events) can include the request URL, and `wrangler.toml` does not say it is off. Failure case: someone enables Workers Logs for debugging and the tokens of all buses land in a log that more people can read. | `index.mjs:9`, `:60-83`; `wrangler.toml`; `PRD-rev4.md` section 9 "Remaining weak spots" | Confirm in the Cloudflare dashboard that Logpush and Workers Logs are off for this Worker and record that in the Gate 2 record. Keep reissue-at-end-of-pilot. Add a device-token age report to the watchdog. | accepted-in-PRD (log setting: human check) |
| D-3 | Low | No rate limit on failed authentication at the Worker. Unauthenticated probes of `/v1/osmand/<x>` each cost a D1 read (`auth.mjs:21-37`). Guessing a 192-bit token is infeasible, so this is cost and noise only. | `ingest.mjs:94-95`, `auth.mjs:21-37` | Add a Cloudflare rate-limit rule on `/v1/*` by IP. | open |
| D-4 | Low | `UrlFetchApp.fetch(..., {followRedirects:true})` sends the `X-Transport-*-Secret` header (`GpsWorker.js:226-233`). If the Worker or a CDN in front ever redirects to another host, the header may be re-sent there. | `GpsWorker.js:227` | Set `followRedirects: false`; treat a 3xx as an error. | open |
| D-5 | Low | The repository secret test only catches long hex. A base64 secret or a webhook URL committed to the Worker repo would pass. (The one scan done here was by pattern, not a full secret scanner.) | `secrets.test.mjs` | Run a secret scanner (for example gitleaks) over both repos once and in CI. | open |
| D-6 | None | Token generation, storage, comparison, one-time display, reissue and revoke; no secret in source. | as above | none | pass |

---

## (e) Personal-data exposure

Data in play: stop coordinates (doorstep stops are effectively home addresses), `Student_Trip_Stops` (admission number, trip, session, stop), `Parent_Notify_Log` (admission numbers and event times), `GPS_Access_Log` (staff addresses and what they viewed), bus tracks (also driver movement; `store_outside_window` devices keep off-hours pings), and the notification text itself.

| ID | Severity | Finding | What was checked | Recommended fix | Status |
|---|---|---|---|---|---|
| E-1 | Medium | The workbook's sharing list is the real boundary, and only one tab is protected. `gpsProtectAccess_` protects `GPS_Access` only (`GpsSetup.js:536-552`). Every other tab, including `Transport_Stops` (coordinates), `Student_Trip_Stops` (admission numbers and stops), `Parent_Notify_Log`, `GPS_Access_Log`, `GPS_Devices` and `Settings` (mode, caps, `alert_email`, heartbeat), is editable by every editor of the workbook, who can also read the coordinates and student data directly without the app. Failure cases: an editor deletes their own rows from `GPS_Access_Log`; changes `parent_notify_mode`; adds a student to a trip so a real template reaches them (PRD R43 already names this one). `ss.getOwner()` also returns nothing in a Shared Drive, which makes the protection call fail quietly (`GpsSetup.js:538-551`, logged only). | `GpsSetup.js:536-552`; `PRD-rev4.md:518`, `:616`; sharing list not visible from the repo | A person lists the workbook's editors and viewers at Gate 2 and removes everyone who does not need it. Protect `GPS_Access_Log` (append-only by the script account), `GPS_Devices`, `Settings` and the feeder-owned log columns. Confirm the workbook is not in a Shared Drive, or handle `getOwner()` returning null. | human check + open |
| E-2 | Low | Doorstep coordinates are copied to several places: the sheet, the Worker's D1 `stops` table (without student links, but with a bus route it is still a home), the 5-minute fleet-config cache and the 6-hour last-good copies in the script cache (`GpsEndpoints.js:30`, `:254`), and the pages of `view` users (B-2). | `GpsWorker.js:151-159`, `readapi.mjs` `applyConfig`, `GpsEndpoints.js:234-256` | Decide whether D1 needs doorstep coordinates or only the geofence centre rounded to about 50 m; shorten the cache TTL for track bodies. | accepted-in-PRD |
| E-3 | Medium | Any `view` account can pull any bus's full track for any date back to the retention limit (90 days). `getGpsTrack(vehicleId, date)` accepts any valid date (`GpsEndpoints.js:342-347`) and the Worker returns up to 20,000 points (`readapi.mjs:64`). For devices with `store_outside_window = Yes` this includes evenings and weekends, i.e. where a driver lives or goes. There is no purpose limit or retention note for staff location. Failure case: a viewer reconstructs a driver's weekend movements. | `GpsEndpoints.js:342-373`; `readapi.mjs:58-68`; `GpsSetup.js` `store_outside_window` | Limit `view` to the last 7 days and in-window points; keep longer history for `manage`; or turn `store_outside_window` off for staff phones except during the verification drive. Add a short staff notice. | open (policy decision) |
| E-4 | Low | The stop importer's report returns admission numbers in its messages (`GpsStops.js:331-352`, `:196-204`), and `gpsImportStops` returns up to 200 characters of any error text (`:836`, `:843`). Manage-only, never logged, shown in the browser. | `GpsStops.js:196-204`, `:331-352`, `:836`, `:843` | Show a row number and reason code only; keep the admission number out of the on-screen report. | open |
| E-5 | Low | The map pages load Leaflet and the QR library from cdnjs and map tiles from `tile.openstreetmap.org`. Those hosts see the viewer's IP, the page referrer and which map area is being viewed (a doorstep area at zoom 19). | `GpsLive.html:9`, `:93`, `:124`; `GpsStopsPage.html:9`, `:112`, `:196` | Accept, or self-host the library inline and use a school tile proxy. Say so in the privacy note. | accepted-in-PRD |
| E-6 | None | Logs and error messages: every `Logger.log` in `Gps*.js` carries a fixed reason, a status, or a short error message; none carries coordinates, admission numbers, tokens, addresses or request bodies (`GpsEvents.js:329`, `:337`, `:376`; `GpsAuth.js:112`, `:133`; `GpsWorker.js:243`; `GpsDaily.js:136`, `:142`; `GpsWatchdog.js:174-184`, `:250`, `:263`; `GpsSetup.js:550`). Refusals are fixed sentences that do not say which of unknown, inactive or under-privileged applied (`GpsAuth.js:20-21`, `:46-47`). `getNotifyLog` omits the admission number (`GpsEndpoints.js:186-194`). The access log stores the viewer's address, the view name, vehicle id and date, not coordinates (`GpsAuth.js:122-131`). The feeder's and Worker's alert texts hold counts, vehicle ids and times only. | as listed | none | pass |

---

## (f) The two-deployment setup, and the public link cannot reach GPS data

What exists (from `appsscript.json:17-20`, `PROJECT.md:43-47` and RFC-GPS-5): one manifest with one `webapp` block, `USER_DEPLOYING` and `ANYONE_ANONYMOUS`. The second, domain-only deployment is a console-only step that is not described anywhere in the repo's manifest. The live version is "not known" (`PROJECT.md:208`, last read: 12).

How the public link is kept away from GPS data: not by a separate code base, but by the fact that every GPS data function refuses unless `getActiveUser().getEmail()` is non-empty and listed (section b). The anonymous deployment always has a blank identity. `doGet` serves the two GPS page shells to anyone; they carry no data (`Code.js:9-24`).

| ID | Severity | Finding | What was checked | Recommended fix | Status |
|---|---|---|---|---|---|
| F-1 | Medium | The claim "the public link cannot reach GPS data" rests on a single check at the top of each function (verified in section b) plus a runtime behaviour that has not been observed (B-5). The second deployment is not represented in source control, so its access setting can drift. If the deploy job redeploys every deployment from the one manifest (anonymous), the domain-only deployment could become anonymous; GPS would then fail closed (everyone blank), not leak, but the pilot would stop and the cause would be hard to see. The estate rule "never create a new deployment where one exists" also conflicts with RFC-GPS-5's "create a second deployment" step unless the deploy job is told about both. | `appsscript.json:17-20`; `PROJECT.md:44-47`, `:208`; repo `CLAUDE.md` "Never create a new deployment where one exists" | Record both deployment IDs and their access settings in `PROJECT.md`, tell the deploy job which one it may update, and make a person verify after every deploy that the domain deployment's access is still "within domain". Add a Gate 2 check list: from a private window the public URL with `?page=gps` shows the sign-in message and every call returns `{ok:false}`. | human check |
| F-2 | Low | The anonymous deployment serves the GPS page shells (`?page=gps`, `?page=gps-stops`) to anyone, which advertises that the feature exists. No data is returned. | `Code.js:9-24` | Optional: return the normal page for these values when the identity is blank. | open |

Failure paths considered and found closed: anonymous call, PIN token only, unlisted address, inactive address, view role on a manage function, unreadable `GPS_Access` tab, thrown identity lookup: all return the refusal in the unit tests, and the code is consistent with them. The caches (`gps_latest_*`, `gps_trk_*`, fleet config) are read only after the role check (`GpsEndpoints.js:218-231`, `:282-291`).

---

## Could not be verified without the Apps Script runtime or the live Worker

1. That `Session.getActiveUser().getEmail()` returns the viewer's address in the domain-restricted deployment executing as the deploying account, and returns blank for anonymous visitors (T26 spike; B-5).
2. The real deployments: how many exist, their access and execute-as settings, which version each serves, and that the public link is not the domain one (F-1).
3. The sharing lists of the transport workbook and of the GCM control sheet, and whether `automations@` (or any group it belongs to) can open the control sheet (C-1, E-1).
4. Who can edit the Apps Script projects (and so read Script Properties) and who can edit the Cloudflare account and its secrets.
5. That the feeder and the transport project actually run under different accounts, and that the feeder has no web app deployment at all (only its manifest was read).
6. That the Script Properties and Worker secrets are set, that the HMAC key name and value match on both sides (A-4), and the real entropy of `READ_SECRET` and `CONFIG_SECRET` (D-1).
7. That the live Worker's Logpush and Workers Logs are off, and what Cloudflare records about request paths (D-2).
8. Behaviour under a real flood of anonymous `doPost` calls and Apps Script's actual quotas (A-2).
9. That Leaflet's string tooltip renders HTML in the version served by cdnjs (B-3). This is from Leaflet 1.9.x's documented behaviour and was not executed.
10. That `gpsProtectAccess_` leaves `GPS_Access` owner-only in this workbook (Shared Drive, owner differences; E-1).
11. The whole path in `shadow_gcm` and `live`: OUTBOX consumption, the blank optional line, the roster check. The feeder README states it has never been run.
12. Git history of the estate repo was not scanned for secrets (only the Worker repo's was, by pattern; D-5).

---

## Gate 2 sign-off

Gate 2 (PRD section 2): per-person sign-in live (R41), this security review signed (T27), the stop sheet supplied (Q12). This document does not sign anything. The block below is for Dan.

| Field | Entry |
|---|---|
| Name | |
| Date | |
| Decision (sign / sign with conditions / do not sign) | |
| Conditions or notes | |
| Findings accepted, with owner and date | |
| Findings that must be closed first | |

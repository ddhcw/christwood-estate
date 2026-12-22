# Transport Management System

**Slug:** `transport`
**Org:** Christwood
**Category:** GAS Web App
**Status:** Launched
**Owner:** Stella Baby
**Contact if broken:** Stella Baby
**Tracker link:** Projects Tracker web app, `?project=Transport%20Management%20System`
**Repo:** `projects/transport` in `ddhcw/christwood-estate`
**Doc status:** Draft — not yet checked by a person

## What it is

Transport Management System keeps the school's fleet records in one Google Sheet. It covers vehicles, drivers, fuel, trips, maintenance, odometer readings, vehicle documents and driver attendance. A Google Apps Script web app sits on top of the Sheet, and the Sheet holds the data.

## Who uses it

Drivers and office staff use the web app without signing in. They log fuel, trips, maintenance, odometer faults and vehicles going off road. Each bus has a QR sticker that opens the app with that vehicle already chosen (`?v=<vehicle>`).

The admin unlocks the app with a shared PIN. The admin manages vehicles, drivers, documents, the attendance roster and attendance, fixes entries and runs reports.

How often each group uses it, and on which devices, cannot be read from code. See Could not verify.

## What it does

- Records fuel, trip and maintenance entries (`addFuel`, `addTrip`, `addMaintenance`). Fuel entries are checked against the last odometer reading and exact duplicates are skipped. Only Diesel and Petrol count towards km per litre.
- Records odometer faults and off-road status for each vehicle. A vehicle is off road when its status is "Under maintenance".
- Admin only: adds, edits and retires vehicles, drivers and vehicle documents. Maintains the attendance roster and marks attendance by day.
- Admin only: edits and voids fuel, maintenance and trip entries. Voiding keeps the row on record but leaves it out of the figures.
- Admin only: a dashboard with a watch list, document expiries, service due and cost per km. The dashboard and the monthly summary are rebuilt every night.
- Admin only: builds the monthly Fuel Process PDF. It is saved to Drive, logged in `Fuel_Reports`, and each fuel row it covers is stamped with that report.
- Admin only: attendance grid, with CSV and PDF export.
- Automatic jobs: nightly dashboard rebuild, nightly backup, morning check email, Monday digest and monthly report. See Triggers.

## Bindings

| Binding field | Value |
|---|---|
| Script ID | `1PheLLKl1u_ONZROMQsgTg9P3y7nziXt-0cinIG3xBnMJ8yCqcSLb5okG` |
| Spreadsheet(s) | `1RATX-5OGVEvfEXd1xzsJOtFDpGxkU_2Xg7wOPcaCF8k` |
| Drive folders by name | `Fleet Tracker Backups`, `Fleet Fuel Reports`, `Fleet Attendance` |
| Runs as | `automations@christwood.edu.in` — the account every app must run as; the deploy job refuses any other |
| Execute as | Deploying user (`USER_DEPLOYING` in the manifest) |
| Web app access | Anyone, without sign-in (`ANYONE_ANONYMOUS`) |
| Live deployment | `AKfycbxoDz…IOpWFmPYqOVJUv` |
| Live version | `12` (last read; see Could not verify) |

## Data it touches

Columns are listed in the order and spelling of `HEADERS` in `Setup.js`. The code reads and writes by position in that list, so see the footguns below before changing a tab.

| Tab | Columns by header name | Who writes them |
|---|---|---|
| `Vehicle_Master` | `vehicle_id`, `reg_no`, `make_model`, `type`, `seating`, `year`, `in_service_date`, `status`, `gps_device_id`, `access_card_id`, `edited_by`, `edited_at`, `off_road_since`, `off_road_entry_id`, `odo_working`, `odo_broken_since`, `route_no` | Admin (add, update, retire). The app, without the PIN, for `status` and the `off_road_*` and `odo_*` fields. |
| `Driver_Master` | `driver_id`, `name`, `licence_no`, `licence_expiry`, `phone`, `assigned_vehicle`, `status`, `edited_by`, `edited_at`, `sort_order` | Admin (add, update, retire). `setupWorkbook` backfills blank `status` and `sort_order`. |
| `Staff` | `name`, `role`, `active` | No code writes this tab. It is kept by hand in the Sheet. |
| `Fuel_Log` | `timestamp`, `date`, `vehicle_id`, `odometer`, `litres`, `amount`, `filled_to_full`, `station`, `paid_by`, `driver_id`, `entered_by`, `entry_id`, `voided`, `edited_by`, `edited_at`, `bill_no`, `product`, `reported_in` | The app, without the PIN (`addFuel`). Admin for edits and voids. The fuel report sets `reported_in`. Setup backfills `entry_id` and `product`. |
| `Maintenance_Log` | `timestamp`, `date`, `vehicle_id`, `odometer`, `category`, `description`, `parts`, `labour`, `vendor`, `approval_ref`, `downtime_days`, `entered_by`, `entry_id`, `voided`, `edited_by`, `edited_at` | The app, without the PIN (`addMaintenance`). Admin for edits and voids. |
| `Trip_Log` | `timestamp`, `date`, `vehicle_id`, `driver_id`, `purpose`, `open_odo`, `close_odo`, `distance`, `start_time`, `end_time`, `entered_by`, `entry_id`, `voided`, `edited_by`, `edited_at` | The app, without the PIN (`addTrip`). Admin for edits and voids. |
| `Document_Register` | `vehicle_id`, `doc_type`, `number`, `issue_date`, `expiry_date` | Admin (`addDocument`). |
| `Odometer_Events` | `timestamp`, `date`, `vehicle_id`, `event`, `reading`, `was_reset`, `note`, `entered_by` | The app, without the PIN (`markOdometerBroken`, `markOdometerWorking`). Admin when a vehicle is added. |
| `Attendance_Roster` | `roster_id`, `label`, `route_no`, `sort_order`, `status`, `edited_by`, `edited_at` | Admin (add, update, retire). |
| `Attendance_Log` | `timestamp`, `date`, `day_key`, `member_id`, `name`, `route_no`, `code`, `note`, `entered_by`, `edited_by`, `edited_at` | Admin (`markAttendanceDay`). One row per person per day, upserted by `day_key`. |
| `Fuel_Reports` | `report_id`, `generated_at`, `from_date`, `to_date`, `rows`, `total_amount`, `generated_by`, `file_url` | The fuel report job, one row per PDF. |
| `Monthly_Summary` | `month`, `vehicle_id`, `reg_no`, `km`, `fuel_cost`, `fuel_cost_per_km`, `efficiency_kmpl`, `maint_cost`, `maint_cost_per_km`, `total_cost_per_km`, `cumulative_maint`, `downtime_days`, `notes` | The nightly rebuild. It clears and rewrites the data rows. Do not type here. |
| `Dashboard` | Drawn by code, not a fixed header row | The nightly rebuild and the dashboard view. Do not type here. |
| `Settings` | `setting`, `value`, `notes` | Setup seeds missing keys only. The owner edits values by hand. |

## Triggers

| Function | Schedule | Owning account | Manual twin |
|---|---|---|---|
| `rebuildAnalytics` | Daily, hour 01 (Asia/Kolkata) | owner not verifiable from code | Fleet menu: Rebuild dashboard now |
| `nightlyBackup` | Daily, hour 02 | owner not verifiable from code | Fleet menu: Back up now |
| `morningChecks` | Daily, hour 07 | owner not verifiable from code | Fleet menu: Run morning checks now |
| `weeklyDigest` | Mondays, hour 08 | owner not verifiable from code | Fleet menu: Send weekly digest now |
| `monthlyReport` | 1st of each month, hour 06 | owner not verifiable from code | Fleet menu: Send monthly report now |

- Fuel, trip, attendance and maintenance entries are all separate sheets with
  their own shapes. A change described as applying to "all entered data" must
  name the sheets it touches — do not assume one shared schema.
- `FixEntries.html` exists to repair bad rows. If a change can create bad rows,
  it needs a matching repair path, per shipping standards §6 (every automated
  job needs a manual on-demand twin).
- Duplicate fuel detection (`duplicateFuelGroups_()`) excludes voided rows
  (`isVoided_(r)`), matching the convention already used by `findDuplicate_`
  elsewhere: a voided row is treated as already human-resolved, so re-flagging
  it would be misleading. This is read-only — it flags, it never merges or
  deletes. If one side of a flagged pair later gets voided via Fix Entries,
  the cluster disappears from the dashboard on the next load; that's expected
  self-resolution, not a bug.
- The fuel report PDF (`FuelReport.js`) has **no route-number column**
  (removed by TICKET-0006, which supersedes TICKET-0002). This was deliberate,
  not a regression: the `routeOf` lookup, the `route_no` field on report rows,
  the `'Route No'` header, and its entry in the `widths` array were all removed
  together so the table stays aligned. Route numbers on vehicles, drivers,
  roster and attendance (`VehicleAdmin.html`, `DriverAdmin.html`,
  `Attendance.js`, `AttendanceForm.html`, roster views in `Script.html`) are a
  separate, unrelated lookup and were untouched — do not conflate the two if a
  future ticket asks about "route numbers" again.

## Live buses (GPS) — G-B

- Page: `<signed-in deployment>/exec?page=gps` (`GpsLive.html`). Shows data only to a signed-in person on `GPS_Access` (RFC-GPS-5); the anonymous deployment shows the sign-in message.
- Script Properties (never in files): `GPS_WORKER_URL` (https origin), `GPS_READ_SECRET`, `GPS_CONFIG_SECRET`. `GPS_CONFIG_LAST_PUSH` is bookkeeping only.
- Menu: Fleet > Push GPS config / Issue / reissue device token / Revoke device token (managers only). The token link and QR show once; only `token_last4` and `token_issued_at` are stored.
- `gps_enabled = Yes` in Settings opens the views. Live data is cached 20 s; if the Worker is down the last copy shows under a red banner.
- `GPS_Access_Log` rows: one per viewer per view per 5 minutes (auto-refresh is not logged again).
- Tests: `cd projects/transport && node --test test/`. Not verified here: anything needing the Apps Script runtime, the live Worker, or a browser.

## GPS ops — G-C

- New files: `GpsWatchdog.js` (15-minute watchdog, Ops Alerts with email fallback, one alert and one recovery per episode), `GpsDaily.js` (nightly and manual upsert of `GPS_Daily` on `day_key`; called from `rebuildAnalytics` inside a try/catch).
- Menu: Fleet > Check GPS now / Pull GPS summary for a date / Turn on GPS watchdog (managers only). The trigger is installed only by that menu item.
- Script Properties added: `OPS_ALERTS_WEBHOOK` (names only here; values never in files). `GPS_WATCHDOG_STATE` is bookkeeping.
- Settings read: `gps_alerts_enabled`, `gps_enabled`, `gps_service_days`, `gps_window_grace_min`, `alert_email`, and `feeder_heartbeat` (optional; absent until the feeder exists).
- The deploying account must re-authorise once for the `script.external_request` scope.
- Full ops guide: `docs/OPS-GPS.md`. Contact and Worker URL are `TODO(human)` there.
- Not verified without the Apps Script runtime: the real trigger, Chat webhook, mail, and `UrlFetchApp` behaviour.

`installTriggers` creates the five triggers above. It is not scheduled itself. It runs from the Fleet menu item "Turn on automatic updates". It first deletes any existing copies of those five, so running it again is safe. `checkDocumentExpiry` is an old name for `morningChecks`, kept so that any older trigger still works. It is not a trigger in the code.

## GPS stop-event intake — G-D

- New file: `GpsEvents.js`. It adds the first `doPost` in this project, a PUBLIC endpoint (the app is `ANYONE_ANONYMOUS`). It accepts only batches from the Worker signed with HMAC-SHA256 (`ts` and `sig` query params, string `${ts}.${body}`, 5-minute window, 100,000-character cap, strict schema, at most 50 events). Any failure answers `{"ok":false}` with no detail. It never logs the body or the signature.
- Script Property added: `GPS_EVENT_HMAC_KEY` (name only; same value as the Worker secret `GAS_EVENT_HMAC_KEY`). Set it by hand; there is no menu item and the value is never in files.
- What it writes: new rows in `Parent_Notify_Log` (one per notify=Yes student per event, key `trip_run_id|admission_no|event_type`), in one write under the script lock, flushed before the reply. Repeats are skipped. New Settings key `gcm_send_window` (07:00-19:00). New log column `expires_at`, added at the end by `setupGpsTabs`; run it once before turning delivery on.
- Row status follows `parent_notify_mode`: `shadow_local` gives `local_only`; `shadow_gcm` and `live` give `pending_feed` only for types in `parent_notify_types` (stop-level types also need `gate_l_passed` = Yes; `live` also needs the trip in `parent_notify_trips`), else `local_only` with the reason in `suppressed_reason`. Outside `gcm_send_window`, or past `expires_at`, the row is `suppressed`. `off` drops the batch.
- Deploying: the web app must be redeployed as a new version for `doPost` to exist. See RFC-GPS-2.

## Stop import and capture — G-F

- Page: `<signed-in deployment>/exec?page=gps-stops` (`GpsStopsPage.html`, `GpsStops.js`; the page cannot share a name with the script file, Apps Script refuses it). **Manage role only** (R41): every server function (`getGpsStops`, `gpsMarkStop`, `gpsTapStop`, `getGpsDwell`, `gpsSaveDwellDraft`, `gpsImportStops`) starts with `gpsRequire_('manage')`. Stop coordinates are effectively home addresses (PRD section 9). It does not depend on `gps_enabled`, so stops can be captured before the live view is opened.
- Import (R30 job 1): reads the school stop sheet named by Settings `stop_import_sheet_id` (blank = off, `TODO(human)`; optional `stop_import_sheet_tab`, blank = first tab). **Q12 is answered in part (G-G)**: the school's real sheet ("Transport [26-27] Bus Route details") is WIDE, so Settings `stop_import_layout = wide_route` reads its Students tab directly (see below). The `long` layout (default) is unchanged: the new `Stop_Import_Map` tab maps each logical field (`stop_name`, `landmark`, `route_no`, `session`, `sequence`, `scheduled_time`, `admission_no`, `student_stop`) to a real header (`source_header`, then `aliases` separated by `|`). It is seeded blank and never rewritten by setup. `Stop_Import_Map` applies to the `long` layout only.
- Wide layout (`stop_import_layout = wide_route`, G-M): stops, trip stops and student stops come from the Students tab only, named by `stop_import_students_tab` (required). `stop_import_sheet_tab` and `Stop_Import_Map` are **not used** by this layout, and the route tab is not read. Headers by name: `Admission`, and the `Route No.` / `Stop no.` / `Pick Up` columns under the `Morning` sub-header (chosen by the sub-header row, not by letter case). `Pick Up` is the child's own pickup address (the stop, matched on normalised text, so differently typed addresses become two stops). `Stop no.` is the pickup ORDER, not a stop id: per trip (route plus `MORNING_PICKUP` on `Transport_Trips`) distinct addresses are ordered by it (ties: first appearance) and numbered 1..n; one address with two numbers is one stop at the smallest, and is reported. Not imported and reported by sheet row: blank route, blank or non-integer stop number, blank Pick Up, bad admission number. A route with no active trip gets one summary line with its student count, after the row problems. Only admission numbers are read into results, never names, and reasons do not repeat addresses. Afternoon and evening are not imported (the dry run says so). A Pick Up that is a placeholder (ditto marks, `-`, `NA`, `same`, `same as above`, under 4 characters) or over 120 characters is reported, not imported. A route with two different active morning trips is reported and none of its children imported. Existing rows are never changed: on a re-run, a child whose stored stop or trip differs from the sheet is reported; if any of a trip's new stops does not fit in `Stop no.` order among the rows already on `Trip_Stops` (or its sequence is taken), none of that trip's new trip stops is added and the report says which stops and admission numbers to place by hand. Every run also reports: any trip whose `Trip_Stops` order contradicts the sheet's `Stop no.` order (trip code and stop ids), and active morning student rows the sheet cannot confirm (row skipped, or child no longer listed), as admission numbers. Report order: those problems, then route summaries, then row problems. Set `stop_import_sheet_id` (`TODO(human)`) before use.
- Rules: stop identity is the normalised stop name; existing rows are never changed (so verified coordinates survive); new stops get blank lat, lon, coord_source and verified_on (the engine skips them); admission numbers become `C0nnnn (C0 plus four digits)` or are reported and not written; student rows get `notify = No` until a manager turns them on; trips are found by route number plus session on `Transport_Trips`. `gpsImportStops(false)` (or anything but `true`) is a dry run and writes nothing to the stop tabs.
- Mark this stop: position is read on the server from the Worker `/v1/latest` for the chosen bus. Refused if the fix is over 60 s old, accuracy is worse than 50 m, or accuracy is not reported. Saves 6 d.p., `driven`, signed-in email, today. A verified stop needs an explicit overwrite and the old values go in the log row.
- Map tap: `map_tap`, within 30 km of the `kind = school` row (refused if the school has no coordinates), 0,0 and out-of-range refused.
- Dwell suggestions: stand-still of 20 s or more within 30 m, not within 30 m of an existing stop. Read-only. A saved suggestion is a draft: chosen `coord_source` (`map_tap` or `driven`) but `verified_by` and `verified_on` stay blank.
- Every save writes one `GPS_Access_Log` row first (`stop_save:`, `stop_draft:` or `stop_import:` plus values); the save is refused if that row cannot be written.
- Tests: `cd projects/transport && node --test test/`. Not verified here: the Apps Script runtime, the real Worker, a browser, or the school sheet.

## Notification strings (en, ta, ta-Latn) - G-K

- Tab `Notify_Strings` (`key`, `en`, `ta`, `ta-Latn`, `notes`), seeded by `setupGpsTabs` from `GPS_NOTIFY_STRINGS` in `GpsSetup.js`. One row per event type: `bus_reached_school`, `bus_left_school`, `bus_approaching`, `bus_at_previous_stop`. Placeholders are `{{Bus}} {{Session}} {{Time}} {{Date}}`, plus `{{ETA}}` (approaching, previous stop) and `{{Previous Stop}}` (previous stop only). Every language of a row has the same set (tested).
- Seeding adds a missing key only. It never rewrites a row that exists, so an edited cell survives every re-run; delete a row to get the shipped wording back on the next run. Columns are found by header name.
- Wording rules (PRD 6.3d): describe the bus, not the child; the student's own stop is never named (only the previous stop, a route landmark); no links, no student placeholder, no free text. `{{Session}}` always arrives as the English label.
- **The `ta` and `ta-Latn` text is a draft. Every row's `notes` says `NEEDS native-speaker review before parents see it`. Do not turn on any Tamil delivery until a native speaker and the safeguarding lead have signed it off.**
- Nothing reads this tab yet: GCM is English-only (Q8), so the two school-event GCM templates use English only (`docs/gcm-requests/TEMPLATES-rows.md` at the repo root). Tamil in GCM is open question Q15; the draft bilingual variants are in that file, marked DRAFT. The stop-level rows are seeded for review only; no GCM template exists for them until Gate L.
- Tests: `test/gps-strings.test.js` (placeholder parity, no URL or student placeholder, seeding twice adds nothing, an edited cell survives). Not verified here: the Apps Script runtime, real Sheets, or any native-speaker judgement.

## Config and secrets

Secrets live in Script Properties, never in source. The Fleet menu sets them.

- `ADMIN_PIN_HASH`: the salted hash of the admin PIN.
- `ADMIN_PIN_SALT`: the salt for that hash.

Settings tab keys (values live in the Sheet): `app_title`, `currency_symbol`, `distance_unit`, `volume_unit`, `alert_email`, `doc_expiry_warning_days`, `replace_window_months`, `replace_maint_costkm_rise_pct`, `replace_efficiency_drop_pct`, `replace_downtime_rise_days`, `replace_require_all_three`, `low_efficiency_kmpl`, `fuel_price_per_litre`, `fuel_price_tolerance_pct`, `service_interval_km`, `service_warn_km`, `service_due_date`, `service_interval_months`, `silent_vehicle_days`, `odo_jump_km`, `off_road_reminder_days`, `odo_broken_reminder_days`, `licence_warning_days`, `weekly_digest`, `monthly_report`, `backup_keep`, `school_name`, `fuel_report_title`, `fuel_report_rows_per_page`, `fuel_report_station`, `report_prepared_by`, `report_prepared_title`, `report_verified_by`, `report_verified_title`, `report_approved_by`, `report_approved_title`, `attendance_week_off`, `attendance_reminder`.

Since RFC-0002 (`TICKET-0004`), `service_due_date` and `service_interval_months` drive `computeServiceDue_` (`Reports.js`). `service_interval_km`/`service_warn_km` are kept as Settings rows (deleting rows destroys entered data) but are no longer read by that calculation.

The manifest sets the time zone to `Asia/Kolkata`. The Sheet's time zone is pinned to match during setup.

## How to operate

First-time setup, in this order:

1. Open the Sheet and run Fleet → Set up workbook. It is safe to run again. It adds missing tabs, headers and settings, and never deletes data.
2. Run Fleet → Set / change admin PIN. Use 4 to 8 digits.
3. Run Fleet → Turn on automatic updates.
4. Deploy the script as a web app, then run Fleet → Show web app link to get the URL.

After a code change: push the code with clasp, then deploy a new web app version. Push before running Set up workbook, so that setup runs the new code. Never edit the code in the Apps Script editor. This repo is the source of truth.

Checks after a change: run Run morning checks now, Rebuild dashboard now and Back up now from the Fleet menu.

Admin sessions: the admin unlocks with the PIN. The session locks after 30 minutes with no admin action.

Fixing bad entries: use Fix Entries in the app. Void a mistaken entry rather than deleting it.

Where errors go: the Apps Script execution log, and exceptions to Stackdriver logging (`exceptionLogging` is `STACKDRIVER`). The morning check, the digest and the monthly report email `alert_email`, or the effective user if it is blank. The code does not post to the Ops Alerts Chat space.

Backups: a dated copy of the Sheet goes to Drive in `Fleet Tracker Backups` each night. The newest `backup_keep` copies are kept (default 30). Older copies go to the Drive bin.

Fuel reports go to `Fleet Fuel Reports`. Attendance PDFs go to `Fleet Attendance`.

## Known footguns

- The fuel, trip, maintenance, odometer and off-road writes need no PIN. Anyone with the web app link can make them, and the entry records only the name typed. The Fleet menu also runs without the PIN. Access to the Sheet is the only gate on the menu. Admin-only actions are checked on the server, but these ones are not.
- The code reads and writes each tab by position in `HEADERS` (`Setup.js`), not by the header text in the Sheet. The only safe change is to append a new column at the end, then run Set up workbook. Moving or inserting columns by hand puts values in the wrong fields. Setup rewrites row 1 on every run, so a renamed header is put back.
- Setup backfills blank cells on old rows. A fuel row with no `product` is read as Diesel, and a vehicle with no `odo_working` value is read as working. Check old data before relying on either.
- Fuel, maintenance and trip entries are separate sheets with their own shapes. A change described as applying to "all entered data" must name the sheets it touches. Do not assume one shared schema.
- `FixEntries.html` exists to repair bad rows. If a change can create bad rows, it needs a matching repair path, per shipping standards §6 (every automated job needs a manual on-demand twin).
- Duplicate fuel detection (`duplicateFuelGroups_()`) excludes voided rows (`isVoided_(r)`), matching the convention already used by `findDuplicate_` elsewhere: a voided row is treated as already human-resolved, so re-flagging it would be misleading. This is read-only. It flags, it never merges or deletes. If one side of a flagged pair later gets voided via Fix Entries, the cluster disappears from the dashboard on the next load. That is expected self-resolution, not a bug.
- The fuel report PDF (`FuelReport.js`) has no route-number column. It was removed by TICKET-0006, which supersedes TICKET-0002. This was deliberate, not a regression. The `routeOf` lookup, the `route_no` field on report rows, the `'Route No'` header, and its entry in the `widths` array were all removed together so the table stays aligned. Route numbers on vehicles, drivers, roster and attendance (`VehicleAdmin.html`, `DriverAdmin.html`, `Attendance.js`, `AttendanceForm.html`, roster views in `Script.html`) are a separate, unrelated lookup and were untouched. Do not conflate the two if a future ticket asks about "route numbers" again.
- When a vehicle's odometer is out of action, its fuel and maintenance are still logged, but km, cost per km and km per litre pause for it. Every day it stays broken is a month with no cost per km figure. The `odo_broken_reminder_days` setting reminds the admin about this.
- The admin PIN is a sensible lock for a school office, not a bank-grade secret. Only the salted hash is stored. Setting a new PIN from the Fleet menu does not ask for the old one.
- Since RFC-0002, fleet-wide service-due tracking is entirely date-driven via
  the `service_due_date` Settings row — the odometer/km basis was dropped. If
  the transport department never sets that date, or sets it once and lets it
  go stale, no vehicle will ever be flagged as due and the system will not
  complain; there is no automated backstop for a missing or stale date. This
  is a known accepted risk from RFC-0002, not a bug.

## Change history

2026-12-22 · G-M · `wide_route` stop import now takes stops and pickup order from the Students tab; re-run problems are reported, never forced
2026-10-20 · T-508a · First draft written from the code
2026-09-18 · S-A433C6E9 · TICKET-0004: service-due switched from km-based to a fleet-wide date (RFC-0002)

## Could not verify

- Trigger owners. Which account owns each of the five time triggers, whether `installTriggers` has been run in production, and when.
- Live header names and column order in each tab, against `HEADERS` in `Setup.js`.
- Who can open the Sheet, who holds edit rights, and who knows the admin PIN.
- Live deployment settings: access, execute-as and version. Version 12 was the last read. The version live now is not known.
- Contact email for Stella Baby. The repo records a name only.
- The Projects Tracker web app `/exec` URL. It is not in this repo. The Tracker link above gives only the query part.
- Who uses the app, how often, and on which devices.
- Whether `alert_email` and the other Settings values are set in production.
- Whether the three Drive folders exist, and how many backup copies are actually kept.
- Whether the broad `spreadsheets` OAuth scope is still needed beside `spreadsheets.currentonly`. The manifest requests both.
- Whether any errors reach the Ops Alerts Chat space. The code has no call to it.

## Shadow review view — G-H

- Page: `<signed-in deployment>/exec?page=gps-shadow` (`GpsShadowPage.html`, `GpsShadow.js`; the page cannot share a name with the script file). Role `view` is enough (R41); `getGpsShadow(date)` starts with `gpsRequire_('view')` and writes a `GPS_Access_Log` row (`shadow:<date>`). It does not need `gps_enabled`, so shadow output can be reviewed before the live view is on.
- Shows, per trip run (default today, any date): each event with its English text (from `Notify_Strings`, `en` column; tries the keys `<event_type>`, `notify_<event_type>`, `notify.<event_type>`, `parent_<event_type>`, otherwise says the text is missing), how many students it went to (a COUNT; no names, admission numbers or dedupe keys are returned), mode, status, suppression reason, ETA error (log's `eta_error_min`, else `actual_crossing_at` minus `created_at + eta_minutes`; positive = later than predicted) and GCM latency (`latency_s`, else `gcm_sent_at` minus `gcm_queued_at`). Several students on one event show the median. A day with no rows shows an empty-state card. "Data as of HH:MM" is the read time.
- Manual twin: Fleet > Replay events for a trip (dry run), and the button on each run for managers (`gpsReplayDryRun(tripCode, date)`, manage role, writes only the audit row `replay_dry:...`). It rebuilds each event from its existing log rows, runs the existing fan-out (`gpsEvFanOut_`) against the current `Student_Trip_Stops` and Settings, and reports counts: would add, would change status, unchanged, no longer match a student. It never writes the log. It does NOT re-derive crossings from GPS pings: that needs the Worker trip engine (R34).
- Assumptions: log time columns are `yyyy-MM-dd HH:mm[:ss]` in Asia/Kolkata, epoch ms or seconds, or ISO with an offset. `Notify_Strings` key naming is not fixed yet (another ticket owns the seed).
- Tests: `test/gps-shadow.test.js`. Not verified here: the Apps Script runtime, a browser, real log data.

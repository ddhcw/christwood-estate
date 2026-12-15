# Transport GPS: ops guide (PRD R23, R25)

For the person who keeps bus tracking running. A second person should be able to follow this page alone.

- Plain words. Short steps.
- No secret value is in this file or anywhere in the repo. Secrets are only named here.
- Status: draft, not yet checked by a person.
- Anything the code does not show is marked **NOT VERIFIED**.

Related pages:
- `../PROJECT.md`: what the transport app is connected to.
- `OPS-NOTIFY.md`: bus messages to parents (modes, pausing, go-live, fixing a stop).
- `DRIVER-CARD.md`: the one-page card for the pilot driver.
- `../../transport-gcm-feeder/README.md`: the feeder project that sends bus messages to GCM.

---

## 1. Who and where

| Thing | Value |
|---|---|
| Worker URL | TODO(human): the `https://` address only, no path. Put it in Script Property `GPS_WORKER_URL` |
| Worker account owner | Dan (Cloudflare account) |
| Worker code | Its own repository, named `christwood-transport-gps`. It is not in this folder. **NOT VERIFIED:** the repository name, and where it lives. PRD R24 says `projects/transport/gps-worker/`, but that folder does not exist in this repo |
| Transport Sheet | The Transport workbook. Its ID is in `PROJECT.md` |
| Feeder project | Its own Apps Script project and its own account. See section 8 |
| Contact if broken | TODO(human) |

---

## 2. Who can do what

| Person | Role in `GPS_Access` | What they can do |
|---|---|---|
| Not signed in | none | Nothing on the GPS pages or menus |
| Signed in, on the list, `view` | view | Open the Live buses page |
| Signed in, on the list, `manage` | manage | Everything `view` can do, plus the Fleet GPS menu items and the stop page |
| Workbook owner | owner | Edit the `GPS_Access` tab. It is locked to the owner |

Rules:
1. The admin PIN does not open any GPS page, menu or data.
2. The server checks the role on every action. A page cannot grant itself access.
3. A person is on the list only with `active` = Yes.
4. **NOT VERIFIED:** that the Fleet menu sees the signed-in person's address in the live Apps Script runtime. The code expects it. Test it with a manager before you rely on it.

---

## 3. Secrets (names only)

Where each secret lives:

| Place | Names |
|---|---|
| Worker secrets (set with `wrangler secret put`, **NOT VERIFIED** here) | `OPS_ALERTS_WEBHOOK`, `READ_SECRET`, `CONFIG_SECRET`, `GAS_EVENT_HMAC_KEY` |
| Transport Script Properties (Apps Script editor, Project Settings) | `GPS_WORKER_URL`, `GPS_READ_SECRET`, `GPS_CONFIG_SECRET`, `GPS_EVENT_HMAC_KEY`, `OPS_ALERTS_WEBHOOK` |
| Feeder Script Properties (feeder project only) | `TRANSPORT_WORKBOOK_ID`, `GCM_CONTROL_SHEET_ID`, `GCM_SHADOW_SPACE`, `OPS_ALERTS_WEBHOOK`, `FEED_LIVE_ALLOWED` |

Rules:
1. The estate owner gives you the values. Never paste a value into a file, the Sheet, a chat or an email.
2. The values must match:
   - `GPS_READ_SECRET` = Worker `READ_SECRET`
   - `GPS_CONFIG_SECRET` = Worker `CONFIG_SECRET`
   - `GPS_EVENT_HMAC_KEY` = Worker `GAS_EVENT_HMAC_KEY`
3. `GPS_EVENT_HMAC_KEY` has no menu item. Set it by hand in Script Properties.
4. `GPS_WATCHDOG_STATE` and `GPS_CONFIG_LAST_PUSH` are bookkeeping, not secrets. Do not edit them.
5. The transport script holds no GCM identifier. Only the feeder does.

---

## 4. Re-authorise after this release

The script now asks for the `script.external_request` permission. The watchdog and the daily pull need it.

1. Sign in as the account that deploys the web app.
2. Open the script once and approve the new permission.
3. Until you do, every Worker call fails.

---

## 5. Scheduled jobs

| What | When | Where it is set |
|---|---|---|
| Worker five-minute job (stale bus alerts, retry of unsent items) | every 5 minutes | Worker config (`*/5 * * * *`). **NOT VERIFIED** here |
| Worker daily roll-up | daily, 18:00 UTC | Worker config (`0 18 * * *`). **NOT VERIFIED** here |
| `gpsWatchdog` | every 15 minutes, only inside service windows | Apps Script trigger, made by Fleet > Turn on GPS watchdog |
| `gpsDailyPull` | about 01:00 each night, last two days | Runs inside the nightly rebuild (`rebuildAnalytics`, 01:00) |
| Feeder run (`feederRun`) | every minute | Feeder project trigger |
| Feeder nightly (`feederNightly`) | about 21:00 each night | Feeder project trigger |

Rules:
1. Fleet > Turn on GPS watchdog makes one trigger. Running it again does not add a second one.
2. Nothing installs the watchdog for you. Run the menu item once.
3. The watchdog posts nothing until `gps_alerts_enabled` = Yes on the Settings tab.
4. The nightly pull does nothing until `gps_enabled` = Yes.

---

## 6. Watchdog alerts: what they mean

The watchdog sends one message when a problem starts. It sends one "recovered" message when the problem ends. A long outage is not one message per run.

| Alert | What it means | What to do |
|---|---|---|
| Worker health check is failing | The Worker is down or cannot be reached | Check the Worker in Cloudflare (owner: Dan). Tell the contact |
| Worker cron silent for more than 15 minutes | The Worker's five-minute job has stopped | Check the Worker's cron in Cloudflare |
| Worker outbox has an item older than 15 minutes | The Worker cannot send something | Check the Worker's logs |
| Parent messages stuck (`pending_feed` or `queued_gcm` for 15 minutes) | The feeder or GCM is behind | See `OPS-NOTIFY.md` |
| Feeder heartbeat older than 5 minutes | The feeder has stopped running | Run Feeder status, then Install triggers (section 8) |

Where alerts go:
1. Ops Alerts (Chat).
2. If Chat fails, the same text is emailed to `alert_email` on the Settings tab. If that is blank, it goes to the workbook owner.
3. If both fail, the watchdog tries again on its next run.

Check now: Fleet > Check GPS now. It runs the same check at once, ignores the service window, and shows what it found. It posts only when `gps_alerts_enabled` = Yes.

---

## 7. Day-to-day tasks

### 7.1 Reissue a phone token

Use this when a phone is lost or its link was shared.

1. Open the Transport Sheet. Use a manager account.
2. Fleet > Issue / reissue device token.
3. Type the device ID (as it appears in `GPS_Devices`).
4. A window shows the new link and a QR code. It shows **once**. Copy or scan it now.
5. The old token stops working at once.
6. The sheet keeps only the last 4 characters of the token.
7. Set up the phone again with the new QR (see `DRIVER-CARD.md`).

### 7.2 Pause a bus

Use this to stop a bus reporting. For example, a bus is off the road.

1. Open the `GPS_Devices` tab.
2. Either:
   - put a past date in `active_to` for that device, or
   - set `status` to `revoked`.
3. Fleet > Push GPS config. This sends the change to the Worker.
4. The Worker stops accepting that bus's pings.

Or use Fleet > Revoke device token. Type the device ID. This works at once. The Worker is told directly, and the device's `status` in `GPS_Devices` becomes `Revoked`. You do not need to push config for this.

To start the bus again after a date-based pause: clear `active_to`, then Fleet > Push GPS config.
To start it again after a revoke: issue a new token (section 7.1). **NOT VERIFIED:** whether a revoked token can be restored without a new one.

### 7.3 Add or remove a person on `GPS_Access`

1. Only the workbook owner can edit this tab.
2. To add someone: add a row with `email`, `name`, `role` (`view` or `manage`), and `active` = Yes.
3. To remove someone: set `active` to No. Do not delete the row, so the history stays.
4. A change takes effect within about one minute.

### 7.4 Pull a daily summary by hand

1. Fleet > Pull GPS summary for a date.
2. Type the date as `yyyy-MM-dd`, or leave it blank for yesterday.
3. It is safe to run again. Each vehicle and trip has one row per day.

### 7.5 Check GPS now

Fleet > Check GPS now. See section 6.

### 7.6 Pause the whole GPS project

Use this for a long stop. For example, the term has ended or the pilot is paused.

1. Settings tab: set `gps_enabled` = No. The Live buses page closes and the nightly pull stops.
2. Settings tab: set `gps_alerts_enabled` = No. The watchdog goes quiet.
3. Fleet > Push GPS config. This sends `gps_alerts_enabled` to the Worker.
4. Stop parent messages too. See `OPS-NOTIFY.md`, section 5.
5. **NOT VERIFIED:** whether the Worker keeps storing pings while `gps_enabled` is No. This step only closes the views and the pull. To stop a bus, use section 7.2.

To start again: set `gps_enabled` and `gps_alerts_enabled` back to Yes, then Fleet > Push GPS config.

### 7.7 Fix a stop

See `OPS-NOTIFY.md`, section 8.

---

## 8. Feeder project (bus messages to parents)

The feeder is a separate Apps Script project. It has no web page. It reads the transport workbook and adds rows to GCM's OUTBOX. It is the only thing that writes bus messages to GCM.

### 8.1 Who and where

| Item | Value |
|---|---|
| Account | TODO(human): the feeder's account name. It must be on GCM's access list and have edit access to the transport workbook |
| Script ID | TODO(human). Create the project, then clone it. The repo has no `.clasp.json` on purpose |
| Code | `projects/transport-gcm-feeder/` in this repo |
| Status | Built, never run in Apps Script (see its README). **NOT VERIFIED** in production |

The web app's account must have **no** access to the GCM control sheet. Check the sharing list before any go-live.

### 8.2 Triggers

1. Open the feeder project in the Apps Script editor.
2. Choose `menuInstallTriggers` in the function list. Click Run.
3. It makes two triggers: `feederRun` every minute, and `feederNightly` at about 21:00.
4. Running it again replaces these two. It does not add copies.
5. Check with `menuFeederStatus`. It lists the triggers and the last nightly run.

### 8.3 Live switch

- `FEED_LIVE_ALLOWED` in the feeder's Script Properties.
- Set to `Yes` only when the feeder owner has been asked and gate 3b is met (`OPS-NOTIFY.md`).
- Any other value blocks live sends.
- The transport Settings tab also needs `parent_notify_mode` = live. Both are needed. Editing the workbook alone cannot start live sends.

### 8.4 Reset a tripped feed guard

The guard stops all feeding when a cap is broken. You will get an Ops Alert: "Feed guard TRIPPED".

1. Do not reset it straight away.
2. Open the transport workbook. Look at `Parent_Notify_Log`. Find out why.
3. Fix the cause (a wrong setting, or a bad row).
4. Open the feeder project. Choose `menuResetFeedGuard`. Click Run.
5. An Ops message says the guard was reset, and by whom.
6. The feeder resumes on its next run. Rows that waited too long are marked `expired`. They are never sent late.

### 8.5 Pause the GCM project

See `OPS-NOTIFY.md`, section 6.

---

## 9. Phase 2 adapter switch

Not built in this folder.

- The Traccar adapter is built and tested, and is switched off until Phase 2 (PRD R6).
- **NOT VERIFIED:** where that switch lives. It is probably in the Worker repo.
- Do not switch it on without the Phase 2 RFC and the VLTD check. Change one bus first, check VLTD, then the rest (PRD section 10).

---

## 10. Checks

Run these from the repo root. They use stubs, so they check the logic only. They do not check Apps Script, the live Worker or a browser.

```
cd projects/transport && node --test test/
cd projects/transport-gcm-feeder && node --test test/
```

After a code change: follow `PROJECT.md` for the push and the new web app version. Do not edit code in the Apps Script editor.

---

## 11. Who to contact

| Need | Contact |
|---|---|
| Transport app and Sheet | Stella Baby (contact email: TODO(human)) |
| Worker and Cloudflare | Dan (contact: TODO(human)) |
| Estate secrets | Estate owner (TODO(human)) |
| Contact if broken | TODO(human) |
| GCM and feeder | See `OPS-NOTIFY.md`, section 10 |

---

## 12. NOT VERIFIED (summary)

1. The Worker repo name and location (PRD R24 and the separate repo disagree).
2. Worker crons, Worker secrets and Worker behaviour when `gps_enabled` is No.
3. The Fleet menu's identity check in the live Apps Script runtime.
4. The Phase 2 adapter switch.
5. The feeder's production status. It is built, but was never run.
6. Trigger owners and whether the triggers are installed in production (see `PROJECT.md`).
7. The Worker's handling of a paused bus (section 7.2).

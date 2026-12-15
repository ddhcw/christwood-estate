# Bus messages to parents: ops addendum (PRD T23)

Read `OPS-GPS.md` first. This page adds the parent message steps.

- Plain words. Short steps.
- Status: draft, not yet checked by a person.
- Nothing here sends a message by itself. A switch sends only when someone changes it.
- Anything the code does not show is marked **NOT VERIFIED**.

**Today (as far as this repo shows):** the mode is `shadow_local`. Nothing is sent to GCM. RFC-GPS-6 is still a Draft. The GCM project row is not applied yet.

---

## 1. The four modes

The mode is one cell on the Settings tab: `parent_notify_mode`.

| Mode | What happens | Who gets a message |
|---|---|---|
| `off` | New batches from the Worker are dropped and counted. Nothing is written. The feeder queues nothing | Nobody |
| `shadow_local` | Events are written to `Parent_Notify_Log` only. Status `local_only` | Nobody |
| `shadow_gcm` | Events go to GCM. Each message goes to the staff shadow space, not to a family | Staff in the shadow space only |
| `live` | Events go to GCM. Each message goes to the family of each student | Families (only after gate 3b) |

Rules:
1. Type the mode exactly: `off`, `shadow_local`, `shadow_gcm` or `live`. Lower case, no spaces.
2. Any other value is safe, but for a different reason:
   - The web app treats it as `shadow_local`. Nothing is sent.
   - The feeder blocks all feeding. Nothing is sent.
3. There is no menu item for the mode. Change it on the Settings tab.
4. You do not need to push GPS config. The mode is not sent to the Worker.
5. The feeder checks the mode about once a minute. Allow two minutes before you judge a change.

---

## 2. Before you change any mode

Check all of these first.

1. Open the Transport Sheet. Look at `Parent_Notify_Log`. Are there rows still `pending_feed` or `queued_gcm`? Note how many.
2. Open the feeder project. Run `menuFeederStatus`. Note the guard state and the triggers.
3. Look at the Ops Alerts space for any open "Feed guard TRIPPED" or "stuck" message.
4. Tell the GCM owner before any change to `shadow_gcm` or `live`.

Do not change the mode while the feed guard is tripped. Fix it first (section 7).

---

## 3. Switch `shadow_local` to `shadow_gcm` (gate 3a)

Gate 3a must be passed before you start. Gate 3a needs **all** of these (PRD 6.4):

- [ ] RFC-GPS-6 is approved. (Repo status: Draft.)
- [ ] The GCM maintainer has applied the `cw-bus-notify` row in the GCM 📋 PROJECTS tab, with Status `PAUSED`.
- [ ] The GCM maintainer has applied the two school templates (`cw-bus-reached-school`, `cw-bus-left-school`). The drafts are in `docs/gcm-requests/TEMPLATES-rows.md`. **NOT VERIFIED:** that they are applied.
- [ ] A person has checked the feeder isolation (PRD R42):
  - the feeder's account can edit the GCM control sheet and the transport workbook;
  - the web app's account (the one that runs the public app) has no access to the GCM control sheet.
- [ ] The feed guard tests pass (PRD R43). Run `node --test test/` in `projects/transport-gcm-feeder`. This checks the logic only.
- [ ] The shadow space is set: feeder Script Property `GCM_SHADOW_SPACE`, in the form `spaces/...`. TODO(human): the space ID.
- [ ] `FEED_LIVE_ALLOWED` is not `Yes`.
- [ ] A named person has recorded gate 3a as passed, with the date, in `PROJECT.md`.

Steps:
1. Settings tab: `gcm_send_window` = `07:00-19:00`.
2. Settings tab: `parent_notify_types` = `bus_reached_school,bus_left_school`. Do not add stop-level types (see section 9).
3. Settings tab: `gate_l_passed` = No.
4. GCM 📋 PROJECTS tab: set the `cw-bus-notify` row to `ACTIVE`. The GCM maintainer does this. Shadow sends need ACTIVE (see section 6).
5. Settings tab: `parent_notify_mode` = `shadow_gcm`.
6. Wait two minutes.
7. Check `Parent_Notify_Log`. A row goes `pending_feed`, then `queued_gcm`, then `sent`.
8. Check the shadow space. You should see one message per student per event. Members should mute the space.

Stay in `shadow_gcm` for at least two weeks (PRD 6.4).

---

## 4. Switch `shadow_gcm` to `live` (gate 3b)

Gate 3b is the full list below. A gate is never skipped. The named person records it in `PROJECT.md`.

- [ ] The shadow measures in PRD section 11 are met. (**NOT VERIFIED** here: the figures were not re-checked in this session.)
- [ ] The GCM RFC is approved, including its points (b) and (f).
- [ ] The safeguarding lead has signed off the wording (PRD 6.3d).
- [ ] The parent notice has gone out in English, Tamil and Tanglish, with an opt-out. TODO(human): who sends it.
- [ ] At least two weeks of `shadow_gcm` have run, and real traffic never tripped the feed guard.
- [ ] The feeder owner has set `FEED_LIVE_ALLOWED` = `Yes`. This is a different account from the one that changes Settings (PRD R42).
- [ ] For stop-level events: Gate L has passed (not expected; see section 9).

Steps:
1. Settings tab: `parent_notify_trips` = the pilot trip code only. TODO(human): the trip code.
2. Feeder project: the feeder owner sets `FEED_LIVE_ALLOWED` = `Yes`.
3. Settings tab: `parent_notify_mode` = `live`.
4. Check `Parent_Notify_Log` for the pilot trip. Rows should go `sent`. Families are real recipients now.

Live needs both switches: the Settings mode and `FEED_LIVE_ALLOWED`. Turning off either one stops live sends.

---

## 5. Switch to `off`

Use this to stop new messages at once.

1. Settings tab: `parent_notify_mode` = `off`.
2. The transport web app drops each new batch from the Worker and counts it. Nothing is written. The feeder queues nothing.
3. Rows already waiting as `pending_feed` expire when their time passes. They are never sent late.
4. Rows already sent to GCM are **not** stopped by this switch. They sit in GCM's OUTBOX as `READY` and still send. To stop those, also pause the GCM project (section 6).

For a full emergency stop, do both: `off` here, and `PAUSED` in GCM.

---

## 6. Pause the GCM project

GCM pause is the emergency stop for the GCM side.

1. Ask the GCM maintainer to set the `cw-bus-notify` row in 📋 PROJECTS to `PAUSED`. TODO(human): the maintainer's contact.
2. A paused project holds its queued rows. The sweeper sends nothing for it.
3. **Important.** Held rows are not expired. GCM cannot expire rows. When the project goes `ACTIVE` again, held rows send, however old they are.
4. So before the project goes `ACTIVE` again, the GCM maintainer must set any stale `cw-bus-notify` rows in OUTBOX to `CANCELLED`.
5. Check the old rows with the maintainer before you restart.

Source of this rule: `docs/gcm-requests/cw-bus-notify-PROJECTS-row.md` and RFC-GPS-6. **NOT VERIFIED:** against the current GCM library source. It was read on 2026-11-19 and not checked again here.

Shadow also needs the project `ACTIVE`. So a `PAUSED` project stops shadow messages too.

---

## 7. Feed guard tripped

The feed guard stops feeding when a cap is broken. You get one Ops Alert: "Feed guard TRIPPED".

1. Leave the mode as it is. The feeder will not feed while the guard is tripped.
2. Open `Parent_Notify_Log`. Find the cause.
3. Fix the cause (a wrong setting, a bad row, or a wrong student link).
4. Open the feeder project. Run `menuResetFeedGuard` from the editor.
5. Check the Ops message that says the guard was reset.
6. Run `menuFeederStatus` to confirm.

Full detail: `projects/transport-gcm-feeder/README.md`.

---

## 8. Fix a stop

A stop with the wrong place means the bus events at that stop are wrong. A stop that is not verified gets **no events**. It is listed as unverified in Fleet > Validate GPS setup.

Use the stop page. It is `?page=gps-stops` on the web app link. Only a manage-role person can use it. Anyone else sees a refusal.

1. Get the web app link from Fleet > Show web app link.
2. Add `?page=gps-stops` to the end. **NOT VERIFIED:** that the link shown by the menu works in this form. Test it.
3. Sign in with your school account. You must be on `GPS_Access` with role `manage`.
4. Pick the stop.
5. Choose one way to set the place:
   - **Mark this stop.** The bus must be at the stop, with its phone on. The server reads the bus position. It refuses the save if the fix is more than 60 seconds old, or the accuracy is worse than 50 m, or no accuracy is reported. Wait and try again.
   - **Map tap.** Tap the place on the map. It must be within 30 km of the school.
6. If the stop is already verified, the page asks you to overwrite. Overwrite only if the new place is right. The old values are written to the log.
7. Save. The page writes a `GPS_Access_Log` row first. If that row cannot be written, the save is refused.
8. Run Fleet > Validate GPS setup.
9. Run Fleet > Push GPS config. The Worker needs the new stop.

Rules:
1. Do not type coordinates into `Transport_Stops` by hand. A hand edit skips the audit row.
2. The stop import never changes an existing stop. So a verified stop keeps its coordinates after a re-import.
3. Stop coordinates are effectively home addresses. Do not share them outside `GPS_Access`.

---

## 9. Things that must stay as they are

1. `gate_l_passed` stays `No`. Stop-level events (`bus_approaching`, the previous-stop event) are not built into the feeder's templates. The code also blocks them while `gate_l_passed` is No.
2. `parent_notify_types` stays `bus_reached_school,bus_left_school` until a decision says otherwise.
3. `FEED_LIVE_ALLOWED` is set only by the feeder owner, and only at gate 3b.
4. Do not add templates, rows or tabs in GCM by hand. Only the GCM maintainer applies them.

---

## 10. Contacts

| Need | Who | Contact |
|---|---|---|
| GCM project, templates, PROJECTS row, OUTBOX | GCM maintainer | TODO(human) |
| GCM owner (decides on first unattended sends) | GCM owner | TODO(human) |
| Feeder account and `FEED_LIVE_ALLOWED` | Feeder owner | TODO(human) |
| Safeguarding wording and first live send | Safeguarding lead | TODO(human) |
| Shadow space members | Transport in-charge | TODO(human) |
| Transport app, Sheet, Settings | Stella Baby (per `PROJECT.md`) | TODO(human): contact |
| Worker | Dan | TODO(human): contact |

Do not add email addresses here without the owner's go-ahead.

---

## 11. NOT VERIFIED (summary)

1. Whether any template or the PROJECTS row is applied in the live GCM control sheet.
2. The GCM sweeper rule that held rows send when a project goes ACTIVE again (section 6). Checked only in the notes of 2026-11-19.
3. The shadow measures and the safeguarding sign-off (sections 3 and 4).
4. The feeder's production behaviour. It was built and tested with stubs only.
5. Whether `menuResetFeedGuard` and the other feeder menu items can be run from the editor in the live project.
6. The `?page=gps-stops` link from the menu (section 8).
7. The exact timing of the feeder's minute trigger.

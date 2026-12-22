'use strict';
// G-H tests: shadow review view (R40) and the replay dry-run twin. Invented data only.
const test = require('node:test');
const assert = require('node:assert');
const { loadGas, makeSpreadsheet } = require('./gas-stubs');

const FILES = ['GpsSetup.js', 'GpsAuth.js', 'GpsWorker.js', 'GpsEndpoints.js', 'GpsEvents.js', 'GpsStops.js', 'GpsShadow.js'];
const J = (x) => JSON.parse(JSON.stringify(x));
const DAY = '2026-11-19';
const RUN = DAY + '|T7M';

function fill(ss, name, objs) {
  const sh = ss.getSheetByName(name), hdr = sh.data[0];
  objs.forEach((o) => sh.appendRow(hdr.map((h) => (o[h] === undefined ? '' : o[h]))));
}
function world(opts) {
  opts = opts || {};
  const ss = makeSpreadsheet();
  const g = loadGas(FILES, { ss, props: {}, email: opts.email === undefined ? 'view@school.test' : opts.email });
  g.run('setupGpsTabs_(SpreadsheetApp.getActiveSpreadsheet())');
  fill(ss, 'GPS_Access', [{ email: 'boss@school.test', role: 'manage', active: 'Yes' }, { email: 'view@school.test', role: 'view', active: 'Yes' }]);
  fill(ss, 'Transport_Stops', [{ stop_id: 'S1', stop_name: 'Anna Nagar', active: 'Yes' }]);
  // Notify_Strings is left as seeded by setupGpsTabs_ (the real GPS_NOTIFY_STRINGS rows).
  fill(ss, 'Transport_Trips', [{ trip_code: 'T7M', session: 'MORNING_PICKUP', vehicle_id: 'BUS-7', active: 'Yes' }]);
  return { g, ss, who: (e) => { g.state.activeEmail = e; } };
}
const row = (o) => Object.assign({ dedupe_key: '', event_id: RUN + '|S1|bus_approaching', created_at: DAY + ' 07:00:00', service_date: DAY,
  trip_run_id: RUN, session: 'MORNING_PICKUP', event_type: 'bus_approaching', stop_id: 'S1', eta_minutes: 5, mode: 'shadow_local', status: 'local_only' }, o);
function seed(w) {
  fill(w.ss, 'Parent_Notify_Log', [
    row({ dedupe_key: RUN + '|C00001|bus_approaching', admission_no: 'C00001', actual_crossing_at: DAY + ' 07:07:30', gcm_queued_at: DAY + ' 07:00:10', gcm_sent_at: DAY + ' 07:00:40' }),
    row({ dedupe_key: RUN + '|C00002|bus_approaching', admission_no: 'C00002', actual_crossing_at: DAY + ' 07:07:30', latency_s: 12 }),
    row({ dedupe_key: RUN + '|C00003|bus_approaching', admission_no: 'C00003', actual_crossing_at: DAY + ' 07:07:30' }),
    row({ dedupe_key: RUN + '|C00001|bus_reached_school', event_id: RUN + '|SCH|bus_reached_school', event_type: 'bus_reached_school', stop_id: 'SCH',
      admission_no: 'C00001', created_at: DAY + ' 08:00:00', eta_minutes: '', status: 'suppressed', suppressed_reason: 'outside_gcm_window', mode: 'shadow_gcm' })
  ]);
}
const get = (w, d) => J(w.g.run('getGpsShadow(' + JSON.stringify(d || DAY) + ')'));

test('view role is allowed; no sign-in and an unlisted address are refused', () => {
  const w = world(); seed(w);
  assert.strictEqual(get(w).ok, true);
  w.who('');
  const r = get(w); assert.strictEqual(r.ok, false); assert.ok(!('runs' in r));
  w.who('stranger@school.test');
  assert.strictEqual(get(w).ok, false);
});

test('counts only: no admission number or dedupe key in the answer', () => {
  const w = world(); seed(w);
  const r = get(w), text = JSON.stringify(r);
  assert.ok(!/C0000\d/.test(text));
  assert.ok(!text.includes('dedupe'));
  const ev = r.runs[0].events[0];
  assert.strictEqual(ev.targets, 3);
  assert.strictEqual(r.totals.targets, 4);
});

test('ETA error and GCM latency arithmetic, text, mode, status, suppression', () => {
  const w = world(); seed(w);
  const r = get(w);
  assert.strictEqual(r.runs.length, 1);
  const [a, b] = r.runs[0].events;
  // predicted 07:05:00, actual 07:07:30 -> +2.5 min
  assert.strictEqual(a.eta_error_min, 2.5);
  // latencies: 30 s (sent minus queued), 12 s (latency_s), none -> median of [12, 30] = 21
  assert.strictEqual(a.gcm_latency_s, 21);
  assert.strictEqual(a.text, 'Bus BUS-7 is about 5 minutes from your stop. 07:00, 2026-11-19 (MORNING_PICKUP).');
  assert.strictEqual(a.mode, 'shadow_local');
  assert.strictEqual(a.status, 'local_only');
  assert.strictEqual(a.status_class, 'stale');
  assert.strictEqual(b.status, 'suppressed');
  assert.strictEqual(b.suppressed_reason, 'outside_gcm_window');
  assert.strictEqual(b.mode, 'shadow_gcm');
  assert.strictEqual(b.eta_error_min, null);
  assert.strictEqual(b.gcm_latency_s, null);
  assert.strictEqual(b.text, 'Bus BUS-7 reached school at 08:00 on 2026-11-19 (MORNING_PICKUP).');
  assert.ok(/^\d\d:\d\d$/.test(r.as_of_text));
});

test('logged eta_error_min wins; negative latency is dropped', () => {
  const w = world();
  fill(w.ss, 'Parent_Notify_Log', [row({ dedupe_key: 'k1', eta_error_min: -1.2, gcm_queued_at: DAY + ' 07:01:00', gcm_sent_at: DAY + ' 07:00:00' })]);
  const ev = get(w).runs[0].events[0];
  assert.strictEqual(ev.eta_error_min, -1.2);
  assert.strictEqual(ev.gcm_latency_s, null);
});

test('missing Notify_Strings text is said plainly', () => {
  const w = world();
  fill(w.ss, 'Parent_Notify_Log', [row({ dedupe_key: 'k1', event_type: 'bus_teleported', event_id: 'e9' })]);
  assert.ok(get(w).runs[0].events[0].text.includes('no English text'));
});

test('an unfillable placeholder stays visible as {{Name}}, never blank; no student data', () => {
  const w = world();
  fill(w.ss, 'Parent_Notify_Log', [
    row({ dedupe_key: 'k1', event_type: 'bus_at_previous_stop', event_id: 'e8', eta_minutes: '', admission_no: 'C00001' })]);
  const t = get(w).runs[0].events[0].text;
  // Bus and the trip come from Transport_Trips; no earlier event at another stop, so Previous Stop and ETA stay as written.
  assert.strictEqual(t, 'Bus BUS-7 has left {{Previous Stop}} and is about {{ETA}} minutes from your stop. 07:00, 2026-11-19 (MORNING_PICKUP).');
  assert.ok(!/C0000\d/.test(t));
  // No trip row for the code: {{Bus}} stays visible rather than blank.
  const w2 = world(); w2.ss.sheets.Transport_Trips.data.length = 1;
  fill(w2.ss, 'Parent_Notify_Log', [row({ dedupe_key: 'k1' })]);
  assert.ok(get(w2).runs[0].events[0].text.startsWith('Bus {{Bus}} is about 5 minutes'));
});

test('a day with no rows gives the empty state, not an error', () => {
  const w = world(); seed(w);
  const r = get(w, '2026-11-20');
  assert.strictEqual(r.ok, true); assert.strictEqual(r.empty, true); assert.deepStrictEqual(r.runs, []);
  assert.strictEqual(get(w, 'nonsense').ok, false);
});

test('every view writes an audit row with the viewer address', () => {
  const w = world(); seed(w);
  get(w);
  const log = w.ss.sheets.GPS_Access_Log.data.slice(1);
  assert.strictEqual(log.length, 1);
  assert.ok(log[0].includes('view@school.test'));
  assert.ok(log[0].includes('shadow:' + DAY));
});

test('dry run: manager only, view role refused', () => {
  const w = world(); seed(w);
  assert.strictEqual(J(w.g.run('gpsReplayDryRun("T7M","' + DAY + '")')).ok, false);
  w.who('');
  assert.strictEqual(J(w.g.run('gpsReplayDryRun("T7M","' + DAY + '")')).ok, false);
});

function snap(w) { return JSON.stringify(Object.keys(w.ss.sheets).filter((n) => n !== 'GPS_Access_Log').map((n) => w.ss.sheets[n].data)); }

test('dry run reports what would change and writes nothing (apart from the audit row)', () => {
  const w = world(); seed(w); w.who('boss@school.test');
  fill(w.ss, 'Student_Trip_Stops', [
    { admission_no: 'C00001', session: 'MORNING_PICKUP', trip_code: 'T7M', stop_id: 'S1', notify: 'Yes', active: 'Yes' },
    { admission_no: 'C00002', session: 'MORNING_PICKUP', trip_code: 'T7M', stop_id: 'S1', notify: 'Yes', active: 'Yes' },
    { admission_no: 'C00004', session: 'MORNING_PICKUP', trip_code: 'T7M', stop_id: 'S1', notify: 'Yes', active: 'Yes' }, // new
    { admission_no: 'C00001', session: 'MORNING_PICKUP', trip_code: 'T7M', stop_id: 'S1', notify: 'No', active: 'Yes' }]);
  // C00003 has a row but is not in Student_Trip_Stops: an orphan.
  const before = snap(w);
  const r = J(w.g.run('gpsReplayDryRun("T7M","' + DAY + '")'));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.dry_run, true);
  assert.strictEqual(r.existing_rows, 4);
  assert.strictEqual(r.events, 2);
  assert.strictEqual(r.would_add, 3); // C00004 approaching, plus the school event for C00002 and C00004
  assert.strictEqual(r.would_orphan, 1); // C00003 (school event row for C00001 is still expected)
  assert.ok(!JSON.stringify(r).includes('C0000'));
  assert.ok(r.limits.includes('Worker'));
  assert.strictEqual(snap(w), before);
  assert.ok(w.ss.sheets.GPS_Access_Log.data.slice(1).some((x) => x.includes('replay_dry:T7M:' + DAY)));
});

test('dry run: a mode change shows as status changes; unchanged rows stay unchanged', () => {
  const w = world(); seed(w); w.who('boss@school.test');
  fill(w.ss, 'Student_Trip_Stops', ['C00001', 'C00002', 'C00003'].map((a) => ({ admission_no: a, session: 'MORNING_PICKUP', trip_code: 'T7M', stop_id: 'S1', notify: 'Yes', active: 'Yes' })));
  const same = J(w.g.run('gpsReplayDryRun("T7M","' + DAY + '")'));
  assert.strictEqual(same.would_add, 2); // the school event was only logged for C00001
  // The seeded school-event row was suppressed in shadow_gcm; in shadow_local it would be local_only now.
  assert.strictEqual(same.would_change_status, 1);
  assert.strictEqual(same.changes[0].change, 'suppressed (outside_gcm_window) -> local_only');
  // Switch to live with the type not enabled: local_only rows would now be local_only (type_not_enabled).
  fill(w.ss, 'Settings', [{ setting: 'parent_notify_mode', value: 'live' }]);
  const live = J(w.g.run('gpsReplayDryRun("T7M","' + DAY + '")'));
  assert.ok(live.would_change_status >= 3);
  assert.ok(live.changes.some((c) => c.change.includes('type_not_enabled')));
});

test('dry run: no rows for the trip is a clean "nothing to replay"; bad input refused', () => {
  const w = world(); seed(w); w.who('boss@school.test');
  const r = J(w.g.run('gpsReplayDryRun("T9X","' + DAY + '")'));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.nothing_to_replay, true);
  assert.strictEqual(J(w.g.run('gpsReplayDryRun("bad code!","' + DAY + '")')).ok, false);
  assert.strictEqual(J(w.g.run('gpsReplayDryRun("T7M","x")')).ok, false);
});

test('gpsShFillText_: exact-case names only; unknown, wrong-case and blank values stay as {{Name}}', () => {
  const w = world();
  const out = w.g.run('gpsShFillText_("{{Bus}} {{bus}} {{Time}} {{Nope}} {{ETA}}", {Bus: "B1", Time: "07:05", ETA: ""})');
  assert.strictEqual(out, 'B1 {{bus}} 07:05 {{Nope}} {{ETA}}');
});

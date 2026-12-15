/**
 * GpsShadow.js — shadow review view (PRD rev 4 R40, T22) and the "Replay events for a trip
 * (dry run)" manual twin.
 *
 *   getGpsShadow(date)               role view   per trip run: events, English text, target COUNT,
 *                                                mode, status, suppression reason, ETA error, GCM latency
 *   gpsReplayDryRun(tripCode, date)  role manage re-evaluates what the existing log rows imply and
 *                                                reports what WOULD change. Writes nothing.
 *   menuReplayDryRun()               Fleet menu twin of the above (managers only)
 *
 * Privacy: Parent_Notify_Log holds admission numbers. They are read here only to be counted;
 * no name, admission number or dedupe_key (which contains one) leaves this file.
 *
 * Every server function starts with gpsRequire_(). The shadow view does not need gps_enabled:
 * it is for reviewing shadow_local output before anything is live.
 *
 * Layout: 1. constants  2. pure logic (unit-tested)  3. Apps Script glue.
 * Functions ending in "_" cannot be called from google.script.run.
 */

// ---- 1. Constants ----------------------------------------------------------

const GPS_SH_MAX_RUNS = 60;
const GPS_SH_MAX_EVENTS_PER_RUN = 200;
/** Notify_Strings key tried for an event type, in order. The first match with English text wins. */
const GPS_SH_STRING_KEYS = ['{t}', 'notify_{t}', 'notify.{t}', 'parent_{t}'];
const GPS_SH_REPLAYABLE = ['local_only', 'pending_feed', 'suppressed'];
const GPS_SH_NO_TEXT = '(no English text in Notify_Strings for this event)';

// ---- 2. Pure logic ---------------------------------------------------------

/**
 * A log time -> epoch ms, or null. Accepts epoch ms, epoch seconds, "yyyy-MM-dd HH:mm[:ss]"
 * (Asia/Kolkata, as the log writes it) and ISO text with Z or an offset.
 */
function gpsShTime_(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') {
    if (!isFinite(v)) return null;
    return v >= 1e11 ? v : (v >= 1e9 ? v * 1000 : null);
  }
  var s = String(v).trim();
  if (/^\d{10,16}$/.test(s)) return gpsShTime_(Number(s));
  var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - 330 * 60000;
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    var t = Date.parse(s);
    return isFinite(t) ? t : null;
  }
  return null;
}

function gpsShNum_(v) {
  if (v === '' || v == null) return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

function gpsShRound1_(n) { return Math.round(n * 10) / 10; }

function gpsShMedian_(arr) {
  if (!arr.length) return null;
  var a = arr.slice().sort(function (x, y) { return x - y; });
  var mid = a.length >> 1;
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

/**
 * ETA error in minutes (actual crossing minus predicted), or null when the row cannot say.
 * Predicted crossing = created_at + eta_minutes. The log's own eta_error_min wins when it is a
 * number. Positive = the bus crossed later than predicted.
 */
function gpsShEtaError_(row) {
  var logged = gpsShNum_(row.eta_error_min);
  if (logged !== null) return gpsShRound1_(logged);
  var actual = gpsShTime_(row.actual_crossing_at), made = gpsShTime_(row.created_at), eta = gpsShNum_(row.eta_minutes);
  if (actual === null || made === null || eta === null) return null;
  return gpsShRound1_((actual - (made + eta * 60000)) / 60000);
}

/** GCM latency in seconds (latency_s, else gcm_sent_at minus gcm_queued_at), or null. Negative = bad data = null. */
function gpsShLatency_(row) {
  var logged = gpsShNum_(row.latency_s);
  if (logged !== null) return logged >= 0 ? gpsShRound1_(logged) : null;
  var sent = gpsShTime_(row.gcm_sent_at), queued = gpsShTime_(row.gcm_queued_at);
  if (sent === null || queued === null || sent < queued) return null;
  return gpsShRound1_((sent - queued) / 1000);
}

/** Status word -> page class. Colour is always paired with the word and an icon on the page. */
function gpsShStatusClass_(status) {
  var s = gpsStr_(status).toLowerCase();
  if (s === 'sent' || s === 'done' || s === 'delivered') return 'done';
  if (s === 'failed' || s === 'error') return 'error';
  if (s === 'pending_feed' || s === 'pending') return 'pending';
  return 'stale'; // local_only, suppressed, expired, anything else
}

/** Notify_Strings rows -> {event_type: English text}. Only the en column is read. */
function gpsShEnglishByType_(stringRows, types) {
  var byKey = {};
  (stringRows || []).forEach(function (r) {
    var k = gpsStr_(r.key);
    if (k && byKey[k] === undefined) byKey[k] = gpsStr_(r.en);
  });
  var out = {};
  (types || []).forEach(function (t) {
    for (var i = 0; i < GPS_SH_STRING_KEYS.length; i++) {
      var v = byKey[GPS_SH_STRING_KEYS[i].replace('{t}', t)];
      if (v) { out[t] = v; return; }
    }
    out[t] = '';
  });
  return out;
}

/**
 * Fill the seeded {{Name}} placeholders (case-sensitive: Bus, Session, Time, Date, ETA,
 * Previous Stop) from `vals`. A name with no value (undefined, null or blank) is left as the
 * literal {{Name}} so a gap is visible, never blank. Values are plain strings from the log row,
 * the trip run and the stop list: no student name or admission number is ever passed in.
 */
function gpsShFillText_(text, vals) {
  if (!text) return GPS_SH_NO_TEXT;
  vals = vals || {};
  return text.replace(/\{\{([^{}]+)\}\}/g, function (all, name) {
    var v = Object.prototype.hasOwnProperty.call(vals, name) ? vals[name] : null;
    return v === null || v === undefined || String(v) === '' ? all : String(v);
  });
}

function gpsShDistinct_(arr) {
  var seen = {}, out = [];
  arr.forEach(function (x) { if (x !== '' && !seen[x]) { seen[x] = true; out.push(x); } });
  return out;
}

/**
 * R40. Log rows for one service date -> runs of events.
 *   logRows     Parent_Notify_Log row objects (by header name)
 *   strings     Notify_Strings row objects
 *   stopNames   {stop_id: stop_name} (optional)
 *   tripVehicles {trip_code: vehicle_id} (optional; fills {{Bus}}, else it stays {{Bus}})
 * {{Previous Stop}} is the stop of the nearest earlier event in the same run at a different stop.
 * One event = one event_id (falls back to trip_run_id|stop_id|event_type). `targets` is the
 * number of log rows (students) for that event; names and admission numbers are never returned.
 */
function gpsShBuildRuns_(logRows, strings, stopNames, tripVehicles) {
  stopNames = stopNames || {};
  tripVehicles = tripVehicles || {};
  var types = gpsShDistinct_((logRows || []).map(function (r) { return gpsStr_(r.event_type); }));
  var english = gpsShEnglishByType_(strings, types);
  var runs = {}, runOrder = [];
  (logRows || []).forEach(function (r) {
    var runId = gpsStr_(r.trip_run_id);
    if (!runId) return;
    var type = gpsStr_(r.event_type), stop = gpsStr_(r.stop_id);
    var evId = gpsStr_(r.event_id) || (runId + '|' + stop + '|' + type);
    if (!runs[runId]) {
      runs[runId] = { trip_run_id: runId, trip_code: runId.indexOf('|') >= 0 ? runId.slice(runId.indexOf('|') + 1) : '',
        session: gpsStr_(r.session), events: {}, order: [], first: null };
      runOrder.push(runId);
    }
    var run = runs[runId];
    var ev = run.events[evId];
    var made = gpsShTime_(r.created_at);
    if (!ev) {
      ev = run.events[evId] = { event_id: evId, event_type: type, stop_id: stop, stop_name: stopNames[stop] || '',
        eta_minutes: gpsShNum_(r.eta_minutes), targets: 0, modes: [], statuses: {}, reasons: [], etaErrs: [], lats: [], first: made, createdText: gpsStr_(r.created_at) };
      run.order.push(evId);
    }
    ev.targets++;
    if (made !== null && (ev.first === null || made < ev.first)) { ev.first = made; ev.createdText = gpsStr_(r.created_at); }
    ev.modes.push(gpsStr_(r.mode));
    var st = gpsStr_(r.status) || 'unknown';
    ev.statuses[st] = (ev.statuses[st] || 0) + 1;
    ev.reasons.push(gpsStr_(r.suppressed_reason));
    var ee = gpsShEtaError_(r); if (ee !== null) ev.etaErrs.push(ee);
    var lt = gpsShLatency_(r); if (lt !== null) ev.lats.push(lt);
    if (made !== null && (run.first === null || made < run.first)) run.first = made;
  });

  var totals = { runs: 0, events: 0, targets: 0, suppressed: 0 };
  var out = runOrder.map(function (id) { return runs[id]; })
    .sort(function (a, b) { return (a.first === null ? 1e15 : a.first) - (b.first === null ? 1e15 : b.first); })
    .slice(0, GPS_SH_MAX_RUNS)
    .map(function (run) {
      var evs = run.order.map(function (k) { return run.events[k]; })
        .sort(function (a, b) { return (a.first === null ? 1e15 : a.first) - (b.first === null ? 1e15 : b.first); })
        .slice(0, GPS_SH_MAX_EVENTS_PER_RUN)
        .map(function (ev, idx, arr) {
          var prevName = '';
          for (var j = idx - 1; j >= 0; j--) {
            if (arr[j].stop_id && arr[j].stop_id !== ev.stop_id) { prevName = arr[j].stop_name || ''; break; }
          }
          var vals = {
            Bus: tripVehicles[run.trip_code] || '', Session: run.session,
            Time: ev.createdText.slice(11, 16), Date: run.trip_run_id.split('|')[0],
            ETA: ev.eta_minutes === null ? '' : String(ev.eta_minutes), 'Previous Stop': prevName
          };
          var names = Object.keys(ev.statuses);
          var status = names.length === 1 ? names[0] : 'mixed';
          var modes = gpsShDistinct_(ev.modes);
          var med = gpsShMedian_(ev.etaErrs), lat = gpsShMedian_(ev.lats);
          totals.events++; totals.targets += ev.targets;
          if (ev.statuses.suppressed) totals.suppressed += ev.statuses.suppressed;
          return {
            event_type: ev.event_type, stop_id: ev.stop_id, stop_name: ev.stop_name,
            text: gpsShFillText_(english[ev.event_type], vals),
            targets: ev.targets, mode: modes.length === 1 ? modes[0] : (modes.length ? modes.join(' / ') : ''),
            status: status, status_class: names.length === 1 ? gpsShStatusClass_(status) : 'pending',
            status_counts: ev.statuses, suppressed_reason: gpsShDistinct_(ev.reasons).join(', '),
            eta_error_min: med === null ? null : gpsShRound1_(med),
            gcm_latency_s: lat === null ? null : gpsShRound1_(lat),
            created_text: ev.createdText.slice(11, 16)
          };
        });
      totals.runs++;
      return { trip_run_id: run.trip_run_id, trip_code: run.trip_code, session: run.session, events: evs };
    });
  return { runs: out, totals: totals };
}

/**
 * Manual twin, pure half. Re-evaluates the events the existing log rows for one trip run imply
 * and reports what WOULD change. Nothing is written. Returns counts only (no admission numbers).
 *   logRows   Parent_Notify_Log rows (all dates is fine; they are filtered here)
 *   students  Student_Trip_Stops rows
 *   settings  Settings as {key: value}
 * Uses the existing fan-out (gpsEvFanOut_) with no existing keys, evaluated at each event's
 * own first log time, so a status that differs is down to the rules or settings changing since.
 * What it cannot do: it does not re-derive crossings from GPS pings. That needs the Worker's
 * trip engine (R34); this is the GAS-side reconciliation only.
 */
function gpsShReplayPlan_(logRows, students, settings, tripCode, date) {
  var runId = date + '|' + tripCode;
  var rows = (logRows || []).filter(function (r) { return gpsStr_(r.trip_run_id) === runId; });
  var plan = { trip_run_id: runId, existing_rows: rows.length, events: 0, would_add: 0, would_orphan: 0,
    would_change_status: 0, unchanged: 0, duplicate_rows: 0, changes: [], mode_now: gpsEvReadSettings_(settings).mode,
    nothing_to_replay: rows.length === 0, notes: [] };
  if (!rows.length) return plan;

  var existing = {}, groups = {}, order = [];
  rows.forEach(function (r) {
    var key = gpsStr_(r.dedupe_key);
    if (key) { if (existing[key]) { plan.duplicate_rows++; return; } existing[key] = r; }
    var type = gpsStr_(r.event_type), stop = gpsStr_(r.stop_id);
    var evId = gpsStr_(r.event_id) || (runId + '|' + stop + '|' + type);
    if (!groups[evId]) { groups[evId] = { r: r, first: null }; order.push(evId); }
    var made = gpsShTime_(r.created_at);
    if (made !== null && (groups[evId].first === null || made < groups[evId].first)) groups[evId].first = made;
  });
  if (plan.mode_now === 'off') plan.notes.push('parent_notify_mode is off now, so the engine would write no rows for any of these events.');

  var expected = {};
  order.forEach(function (id) {
    var g = groups[id], r = g.r;
    var nowMs = g.first === null ? 0 : g.first;
    var expiresAt = gpsShTime_(r.expires_at);
    var ev = { event_key: id, trip_run_id: runId, service_date: date, trip_code: tripCode, session: gpsStr_(r.session),
      stop_id: gpsStr_(r.stop_id), event_type: gpsStr_(r.event_type), eta_minutes: gpsShNum_(r.eta_minutes),
      expires_at: expiresAt === null ? nowMs + 20 * 60000 : expiresAt };
    plan.events++;
    var res = gpsEvFanOut_([ev], students, {}, settings, nowMs);
    res.rows.forEach(function (nr) { expected[nr.dedupe_key] = nr; });
  });

  var changeCount = {};
  Object.keys(expected).forEach(function (k) {
    var nr = expected[k], old = existing[k];
    if (!old) { plan.would_add++; return; }
    var oldStatus = gpsStr_(old.status), oldReason = gpsStr_(old.suppressed_reason);
    if (GPS_SH_REPLAYABLE.indexOf(oldStatus) >= 0 && (oldStatus !== nr.status || oldReason !== nr.suppressed_reason)) {
      plan.would_change_status++;
      var label = oldStatus + (oldReason ? ' (' + oldReason + ')' : '') + ' -> ' + nr.status + (nr.suppressed_reason ? ' (' + nr.suppressed_reason + ')' : '');
      changeCount[label] = (changeCount[label] || 0) + 1;
    } else plan.unchanged++;
  });
  Object.keys(existing).forEach(function (k) { if (!expected[k]) plan.would_orphan++; });
  plan.changes = Object.keys(changeCount).sort().map(function (l) { return { change: l, rows: changeCount[l] }; });
  if (plan.would_orphan) plan.notes.push(plan.would_orphan + ' existing row(s) no longer match a student on this trip and session (inactive, notify off, moved, or session mismatch). They would be left alone, not deleted.');
  return plan;
}

// ---- 3. Apps Script glue ---------------------------------------------------

function gpsShRefusal_(auth) { return { ok: false, error: String(auth.error || 'You do not have access to this.') }; }

function gpsShStopNames_(ss) {
  var m = {};
  try { gpsReadTab_(ss, GPS_SHEETS.STOPS).forEach(function (s) { var id = gpsStr_(s.stop_id); if (id) m[id] = gpsClampStr_(s.stop_name, 120); }); }
  catch (e) { /* no stops tab: stop ids are shown instead */ }
  return m;
}

function gpsShTripVehicles_(ss) {
  var m = {};
  try { gpsReadTab_(ss, GPS_SHEETS.TRIPS).forEach(function (t) { var c = gpsStr_(t.trip_code), v = gpsStr_(t.vehicle_id); if (c && v && !m[c]) m[c] = gpsClampStr_(v, 40); }); }
  catch (e) { /* no trips tab: {{Bus}} stays visible */ }
  return m;
}

/** R40. Events per trip run for one service date (default today). Role: view. */
function getGpsShadow(date) {
  var auth = gpsRequire_('view');
  if (!auth.ok) return gpsShRefusal_(auth);
  var day = gpsStr_(date) || gpsServiceDate_(Date.now());
  if (!GPS_DATE_RE.test(day)) return { ok: false, error: 'That date is not valid.' };
  if (!gpsAudit_(auth.email, 'shadow:' + day)) return { ok: false, error: 'Could not record this view. Please try again.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var log, strings = [];
  try { log = gpsReadTab_(ss, GPS_SHEETS.NOTIFY_LOG); }
  catch (e) { return { ok: false, error: 'The notification log is not set up yet.' }; }
  try { strings = gpsReadTab_(ss, GPS_SHEETS.STRINGS); } catch (e) { /* text shows as missing */ }
  var rows = log.filter(function (r) { return gpsStr_(r.service_date) === day; });
  var built = gpsShBuildRuns_(rows, strings, gpsShStopNames_(ss), gpsShTripVehicles_(ss));
  var latest = null;
  rows.forEach(function (r) { var t = gpsShTime_(r.created_at); if (t !== null && (latest === null || t > latest)) latest = t; });
  var nowMs = Date.now();
  return { ok: true, role: auth.role, date: day, as_of_text: gpsFormatHm_(nowMs),
    latest_event_text: latest === null ? '' : gpsFormatHm_(latest),
    mode_now: gpsEvReadSettings_(gpsStopsSettings_(ss)).mode,
    empty: built.runs.length === 0, totals: built.totals, runs: built.runs };
}

/** Manual twin: replay events for a trip (dry run). Role: manage. Writes nothing to any tab. */
function gpsReplayDryRun(tripCode, date) {
  var auth = gpsRequire_('manage');
  if (!auth.ok) return gpsShRefusal_(auth);
  var code = gpsStr_(tripCode), day = gpsStr_(date) || gpsServiceDate_(Date.now());
  if (!GPS_EV_ID_RE.test(code)) return { ok: false, error: 'That trip is not valid.' };
  if (!GPS_DATE_RE.test(day)) return { ok: false, error: 'That date is not valid.' };
  if (!gpsAudit_(auth.email, 'replay_dry:' + code + ':' + day)) return { ok: false, error: 'Could not record this view. Please try again.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var log, students;
  try { log = gpsReadTab_(ss, GPS_SHEETS.NOTIFY_LOG); students = gpsReadTab_(ss, GPS_SHEETS.STUDENT_STOPS); }
  catch (e) { return { ok: false, error: 'The GPS tabs are not set up yet.' }; }
  var plan = gpsShReplayPlan_(log, students, gpsStopsSettings_(ss), code, day);
  plan.ok = true; plan.dry_run = true; plan.as_of_text = gpsFormatHm_(Date.now());
  plan.limits = 'GAS-side reconciliation only. Crossings are not re-derived from GPS pings; that needs the Worker trip engine.';
  return plan;
}

/** Fleet menu twin (managers only). */
function menuReplayDryRun() {
  var ui = SpreadsheetApp.getUi();
  var auth = gpsMenuGuard_(ui);
  if (!auth.ok) return;
  var def = gpsServiceDate_(Date.now());
  var p = ui.prompt('Replay events for a trip (dry run)', 'Trip code, then a comma, then the date (yyyy-MM-dd, blank = today ' + def + '). Example: T7M,' + def + '. Nothing is written.', ui.ButtonSet.OK_CANCEL);
  if (p.getSelectedButton() !== ui.Button.OK) return;
  var parts = gpsStr_(p.getResponseText()).split(',');
  var r = gpsReplayDryRun(gpsStr_(parts[0]), gpsStr_(parts[1]) || def);
  if (!r.ok) { ui.alert('Replay (dry run)', 'Not run. ' + r.error, ui.ButtonSet.OK); return; }
  ui.alert('Replay (dry run)', r.nothing_to_replay
    ? 'No log rows for ' + r.trip_run_id + '.'
    : r.trip_run_id + ': ' + r.events + ' event(s), ' + r.existing_rows + ' row(s).\nWould add ' + r.would_add + ', change status on ' + r.would_change_status +
      ', leave ' + r.unchanged + ' as is; ' + r.would_orphan + ' no longer match a student.\nNothing was written.\n' + r.limits, ui.ButtonSet.OK);
}

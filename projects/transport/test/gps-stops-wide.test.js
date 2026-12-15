'use strict';
// G-G tests: wide route-sheet stop importer. Invented fixtures only (fake addresses, fake admissions).
const test = require('node:test');
const assert = require('node:assert');
const { loadGas, makeSpreadsheet, snapshot } = require('./gas-stubs');

const FILES = ['GpsSetup.js', 'GpsAuth.js', 'GpsWorker.js', 'GpsEndpoints.js', 'GpsStops.js'];
const J = (x) => JSON.parse(JSON.stringify(x));
const PROPS = { GPS_WORKER_URL: 'https://worker.example.test', GPS_READ_SECRET: 'R' };
const SRC_ID = 'SRC01235789012345678901234';

function fill(ss, name, objs) {
  const sh = ss.getSheetByName(name), hdr = sh.data[0];
  objs.forEach((o) => sh.appendRow(hdr.map((h) => (o[h] === undefined ? '' : o[h]))));
}
function tab(data) {
  return { getLastRow: () => data.length, getLastColumn: () => Math.max(...data.map((r) => r.length)),
    getRange: (r, c, nr, nc) => ({ getValues: () => { tab.reads++; return data.slice(r - 1, r - 1 + nr).map((row) => Array.from({ length: nc }, (_, j) => (row[c - 1 + j] === undefined ? '' : row[c - 1 + j]))); } }) };
}
tab.reads = 0;
function book(tabs) {
  const t = {}; Object.keys(tabs).forEach((k) => { t[k] = tab(tabs[k]); });
  return { getSheets: () => Object.values(t), getSheetByName: (n) => t[n] || null };
}

const ROUTES = [
  ['Route No', 'Bus number', 'Stop 1', 'Stop 2', 'Stop 3', 'Stop 4'],
  ['R1', 'TN 01', '  Rose Villa,  Test Street,   Faketown ', '', 'Lake Corner, Test Street', 'Market Gate'],
  ['R2', 'TN 02', 'rose villa, test street, faketown', 'Hill Top', '', ''],
  ['R3', 'TN 03', 'Nowhere Stop', '', '', ''],
  ['', '', 'Orphan Stop', '', '', ''],
  ['R1A', '', 'Dup Stop', 'dup  stop', '', '']
];
const STUDENTS = [
  ['Sl. No.', 'Admission', 'Name of the Students', 'Grade', 'Section', 'Route No.', 'Stop no.', 'Pick Up', 'Route', 'Stop No.', 'Dropping point'],
  ['', '', '', '', '', 'Morning', '', '', 'Afternoon/Evening', '', ''],
  [1, 'C01234', 'Test Child One', '5', 'A', 'R1', 3, 'Lake Corner', 'R2', 1, 'Rose Villa'],
  [2, '1235', 'Test Child Two', '5', 'B', 'R2', 2, 'Hill Top', 'R1', 4, ''],
  [3, 'bad-no', 'Test Child Three', '6', 'A', 'R1', 1, '', '', '', ''],
  [4, 'C01236', 'Test Child Four', '6', 'A', 'R1', 2, '', '', '', ''],
  [5, 'C01237', 'Test Child Five', '6', 'A', 'R9', 1, '', '', '', ''],
  [6, 'C01238', 'Test Child Six', '6', 'A', 'R1', 4, 'Totally Different Place', '', '', ''],
  [7, 'C01234', 'Test Child One', '5', 'A', 'R1', 1, '', '', '', '']
];

function world(opts) {
  opts = opts || {};
  const ss = makeSpreadsheet();
  const sources = { [SRC_ID]: book({ 'Bus Stop - Morning': opts.routes || ROUTES, Students: opts.students || STUDENTS }) };
  const g = loadGas(FILES, { ss, props: PROPS, sources, email: 'boss@school.test', fetch: () => ({ status: 404, body: {} }) });
  g.run('setupGpsTabs_(SpreadsheetApp.getActiveSpreadsheet())');
  const st = ss.sheets.Settings;
  const set = (k, v) => { st.data.forEach((r) => { if (r[0] === k) r[1] = v; }); };
  set('stop_import_sheet_id', SRC_ID);
  set('stop_import_layout', 'wide_route');
  set('stop_import_sheet_tab', 'Bus Stop - Morning');
  if (opts.students !== null) set('stop_import_students_tab', 'Students');
  fill(ss, 'GPS_Access', [{ email: 'boss@school.test', role: 'manage', active: 'Yes' }]);
  fill(ss, 'Transport_Trips', [{ trip_code: 'T1M', session: 'MORNING_PICKUP', route_no: 'R1', active: 'Yes' },
    { trip_code: 'T2M', session: 'MORNING_PICKUP', route_no: 'r2', active: 'Yes' },
    { trip_code: 'T1AM', session: 'MORNING_PICKUP', route_no: 'R1A', active: 'Yes' }]);
  return { g, ss, set, rows: (n) => ss.sheets[n].data.slice(1) };
}
const call = (w, code) => J(w.g.run(code));
const TRIPS = [{ trip_code: 'T1M', session: 'MORNING_PICKUP', route_no: 'R1', active: 'Yes' }, { trip_code: 'T2M', session: 'MORNING_PICKUP', route_no: 'R2', active: 'Yes' }];
function parse(w, routes, students) {
  return J(w.g.sandbox.gpsParseWide_(routes, students, TRIPS));
}

test('route tab: gaps keep true sequence numbers; messy address is one clean stop', () => {
  const w = world();
  const p = J(w.g.sandbox.parseWideRouteStops(ROUTES, { trips: TRIPS }));
  const r1 = p.tripStops.filter((t) => t.trip_code === 'T1M').map((t) => t.sequence);
  assert.deepStrictEqual(r1, [1, 3, 4]);
  const names = p.stops.map((s) => s.stop_name);
  assert.strictEqual(names[0], 'Rose Villa, Test Street, Faketown');
});

test('same address on two routes: one stop, two trip stops', () => {
  const w = world();
  const p = J(w.g.sandbox.parseWideRouteStops(ROUTES, { trips: TRIPS }));
  assert.strictEqual(p.stops.filter((s) => s.key === 'rose villa, test street, faketown').length, 1);
  assert.strictEqual(p.tripStops.filter((t) => t.stop_key === 'rose villa, test street, faketown').length, 2);
});

test('route with no active trip, blank route and duplicate stop in a route are reported, never dropped', () => {
  const w = world();
  const p = J(w.g.sandbox.parseWideRouteStops(ROUTES, { trips: TRIPS }));
  const why = p.unmapped.map((u) => u.reason).join('\n');
  assert.match(why, /No active trip.*R3/);
  assert.match(why, /Route number is blank/);
  assert.ok(p.tripStops.every((t) => t.trip_code !== undefined));
  const dup = J(w.g.sandbox.parseWideRouteStops(ROUTES, { trips: [{ trip_code: 'TA', session: 'MORNING_PICKUP', route_no: 'R1A', active: 'Yes' }] }));
  assert.match(dup.unmapped.map((u) => u.reason).join('\n'), /same stop twice/);
  assert.strictEqual(dup.tripStops.filter((t) => t.trip_code === 'TA').length, 1);
  assert.deepStrictEqual(p.unmapped.filter((u) => /No active trip/.test(u.reason)).length, 2, 'R3 and R1A have no trip here');
});

test('missing Route No header is reported in missing', () => {
  const w = world();
  const p = J(w.g.sandbox.parseWideRouteStops([['Foo', 'Stop 1'], ['x', 'y']], { trips: TRIPS }));
  assert.ok(p.missing.length);
});

test('students: join by route + stop number, sub-header skipped, afternoon columns ignored', () => {
  const w = world();
  const p = parse(w, ROUTES, STUDENTS);
  const by = {}; p.studentStops.forEach((s) => { by[s.admission_no] = s; });
  assert.strictEqual(by.C01234.stop_key, 'lake corner, test street');
  assert.strictEqual(by.C01234.trip_code, 'T1M');
  assert.strictEqual(by.C01235.stop_key, 'hill top');
  assert.strictEqual(by.C01235.trip_code, 'T2M');
  assert.ok(p.notes.includes('afternoon and evening not imported'));
  assert.strictEqual(p.studentStops.length, 3, 'one, two, six');
});

test('morning vs afternoon chosen by sub-header, not letter case', () => {
  const w = world();
  // swap the group labels: now the columns headed "Route"/"Stop No." are Morning
  const sw = STUDENTS.map((r) => r.slice());
  sw[1][5] = 'Afternoon/Evening'; sw[1][8] = 'Morning';
  const p = parse(w, ROUTES, sw);
  const by = {}; p.studentStops.forEach((s) => { by[s.admission_no] = s; });
  assert.strictEqual(by.C01234.stop_key, 'rose villa, test street, faketown', 'R2 stop 1');
  assert.strictEqual(by.C01234.trip_code, 'T2M');
});

test('students: bad admission, unknown route, missing stop number, differing Pick Up, duplicate admission reported', () => {
  const w = world();
  const p = parse(w, ROUTES, STUDENTS);
  const why = p.unmapped.map((u) => u.reason).join('\n');
  assert.match(why, /not in C0nnnn form/);
  assert.match(why, /C01236: route R1 has no Stop 2/);
  assert.match(why, /C01237: route R9 has no Stop 1/);
  assert.match(why, /C01238: the Pick Up text differs/);
  assert.match(why, /C01234 appears twice/);
  assert.ok(!p.studentStops.some((s) => s.admission_no === 'C01236' || s.admission_no === 'C01237'));
  assert.strictEqual(p.studentStops.filter((s) => s.admission_no === 'C01234').length, 1);
});

test('no student name appears in any output', () => {
  const w = world();
  const p = parse(w, ROUTES, STUDENTS);
  const text = JSON.stringify(p) + JSON.stringify(call(w, 'gpsImportStops(false)'));
  assert.ok(!/Test Child/.test(text));
  w.g.run('gpsImportStops(true)');
  const all = JSON.stringify(w.ss.sheets.Student_Trip_Stops.data) + JSON.stringify(w.ss.sheets.Transport_Stops.data);
  assert.ok(!/Test Child/.test(all));
});

test('dry run writes nothing; apply twice creates no duplicates; students start notify No', () => {
  const w = world();
  const before = snapshot(w.ss);
  const d = call(w, 'gpsImportStops(false)');
  assert.strictEqual(d.ok, true); assert.strictEqual(d.dry_run, true); assert.strictEqual(d.layout, 'wide_route');
  assert.ok(d.counts.stops_new > 0 && d.counts.trip_stops_new > 0 && d.counts.student_stops_new === 3);
  assert.ok(d.notes.includes('afternoon and evening not imported'));
  assert.strictEqual(w.rows('Transport_Stops').length, 0);
  assert.strictEqual(w.rows('Trip_Stops').length, 0);
  assert.strictEqual(w.rows('Student_Trip_Stops').length, 0);
  const a = call(w, 'gpsImportStops(true)');
  assert.strictEqual(a.applied, true);
  const n = [w.rows('Transport_Stops').length, w.rows('Trip_Stops').length, w.rows('Student_Trip_Stops').length];
  assert.deepStrictEqual(n.slice(1), [a.counts.trip_stops_new, 3]);
  assert.ok(w.rows('Student_Trip_Stops').every((r) => r[4] === 'No'));
  const b = call(w, 'gpsImportStops(true)');
  assert.strictEqual(b.counts.stops_new + b.counts.trip_stops_new + b.counts.student_stops_new, 0);
  assert.deepStrictEqual([w.rows('Transport_Stops').length, w.rows('Trip_Stops').length, w.rows('Student_Trip_Stops').length], n);
  void before;
});

test('students tab blank: stops and trip stops only, with a note', () => {
  const w = world({ students: null });
  const d = call(w, 'gpsImportStops(false)');
  assert.strictEqual(d.counts.student_stops_new, 0);
  assert.ok(d.counts.trip_stops_new > 0);
  assert.ok(d.notes.some((x) => /students tab not set/.test(x)));
});

test('each tab is read with one getValues call', () => {
  const w = world();
  tab.reads = 0;
  call(w, 'gpsImportStops(false)');
  assert.strictEqual(tab.reads, 2);
});

test('layout setting: defaults to long; long layout still works; bad value refused', () => {
  const w = world();
  assert.strictEqual(call(w, 'gpsImportLayout_({})'), 'long');
  assert.strictEqual(call(w, "gpsImportLayout_({stop_import_layout:'Wide_Route'})"), 'wide_route');
  w.set('stop_import_layout', 'sideways');
  const r = call(w, 'gpsImportStops(false)');
  assert.strictEqual(r.ok, false); assert.match(r.error, /long or wide_route/);
  // long layout through the same entry point
  const w2 = world();
  w2.set('stop_import_layout', 'long');
  const map = w2.ss.sheets.Stop_Import_Map;
  map.data.forEach((row) => { if (row[0] === 'stop_name') row[1] = 'Route No'; });
  const d = call(w2, 'gpsImportStops(false)');
  assert.strictEqual(d.ok, true); assert.strictEqual(d.layout, 'long');
});

test('9,000-row students fixture parses fast', () => {
  const w = world();
  const rows = [STUDENTS[0], STUDENTS[1]];
  for (let i = 0; i < 9000; i++) rows.push([i, 'C0' + String(1000 + i), 'Kid ' + i, '5', 'A', 'R1', 1 + (i % 4), '', '', '', '']);
  const t0 = Date.now();
  const p = parse(w, ROUTES, rows);
  const ms = Date.now() - t0;
  assert.ok(p.studentStops.length > 6000, 'got ' + p.studentStops.length);
  assert.ok(ms < 1000, 'took ' + ms + ' ms');
});

'use strict';
// G-M tests: wide_route stop importer (Students tab only). Invented fixtures only (fake addresses, fake admissions).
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

const HDR = ['Sl. No.', 'Admission', 'Name of the Students', 'Grade', 'Section', 'Route No.', 'Stop no.', 'Pick Up', 'Route', 'Stop No.', 'Dropping point'];
const SUB = ['', '', '', '', '', 'Morning', '', '', 'Afternoon/Evening', '', ''];
const kid = (adm, route, no, pick, a) => [1, adm, 'Test Child', '5', 'A', route, no, pick, (a || [])[0] || '', (a || [])[1] || '', (a || [])[2] || ''];
// Sheet row = index in STUDENTS + 1.
const STUDENTS = [HDR, SUB,
  kid('C01001', 'R1', 44, 'Lake Corner'),                 // 3
  kid('C01002', 'R1', 7, '  Rose   Villa, Test Street '), // 4
  kid('C01003', 'R1', 7, 'rose villa, test street'),      // 5 sibling
  kid('C01004', 'R1', 7, 'Hill Top'),                     // 6 second address on number 7
  kid('C01005', 'R1', 12, 'Market Gate'),                 // 7
  kid('C01006', 'R1', 3, 'Market Gate'),                  // 8 same address, smaller number
  kid('C01007', 'R1', '', 'Blank Number Place'),          // 9
  kid('C01008', 'R1', '2.5', 'Half Number Place'),        // 10
  kid('C01009', 'R1', 4, ''),                             // 11
  kid('bad-no', 'R1', 4, 'Bad Admission Place'),          // 12
  kid('C01010', 'R9', 1, 'Ghost Road'),                   // 13
  kid('C01011', 'R9', '', ''),                            // 14
  kid('bad', 'R8', 2, 'Ghost Lane'),                      // 15
  kid('C01012', '', '', '', ['R2', 1, 'Rose Villa']),     // 16 no morning bus
  ['', '', '', '', '', '', '', '', '', '', ''],            // 17
  kid('1013', 'r2', 9, 'Rose Villa, Test Street'),        // 18
  kid('C01001', 'R1', 1, 'Somewhere Else'),               // 19 duplicate admission
  kid('C01014', '', 5, 'No Route Place')                  // 20
];
const TRIP_ROWS = [{ trip_code: 'T1M', session: 'MORNING_PICKUP', route_no: 'R1', active: 'Yes' },
  { trip_code: 'T2M', session: 'MORNING_PICKUP', route_no: 'R2', active: 'Yes' },
  { trip_code: 'T8M', session: 'MORNING_PICKUP', route_no: 'R8', active: 'No' }];

function world(opts) {
  opts = opts || {};
  const ss = makeSpreadsheet();
  // No route tab at all: wide_route must not need one.
  const sources = { [SRC_ID]: book({ Students: opts.students || STUDENTS }) };
  const g = loadGas(FILES, { ss, props: PROPS, sources, email: 'boss@school.test', fetch: () => ({ status: 404, body: {} }) });
  g.run('setupGpsTabs_(SpreadsheetApp.getActiveSpreadsheet())');
  const st = ss.sheets.Settings;
  const set = (k, v) => { st.data.forEach((r) => { if (r[0] === k) r[1] = v; }); };
  set('stop_import_sheet_id', SRC_ID);
  set('stop_import_layout', 'wide_route');
  set('stop_import_students_tab', 'Students');
  fill(ss, 'GPS_Access', [{ email: 'boss@school.test', role: 'manage', active: 'Yes' }]);
  fill(ss, 'Transport_Trips', TRIP_ROWS);
  return { g, ss, set, rows: (n) => ss.sheets[n].data.slice(1) };
}
const call = (w, code) => J(w.g.run(code));
function parse(w, students) { return J(w.g.sandbox.gpsParseWide_(students || STUDENTS, TRIP_ROWS)); }
const trip = (p, code) => p.tripStops.filter((t) => t.trip_code === code).map((t) => [t.sequence, t.stop_key]);
const at = (p, row) => p.unmapped.filter((u) => u.row === row).map((u) => u.reason).join('\n');

test('order by stop number (gaps, over 40), ties by first appearance, sequences 1..n', () => {
  const p = parse(world());
  assert.deepStrictEqual(trip(p, 'T1M'), [[1, 'market gate'], [2, 'rose villa, test street'], [3, 'hill top'], [4, 'lake corner']]);
  assert.deepStrictEqual(trip(p, 'T2M'), [[1, 'rose villa, test street']]);
});

test('siblings share one stop without a report; one stop per address across routes', () => {
  const p = parse(world());
  assert.strictEqual(p.stops.filter((s) => s.key === 'rose villa, test street').length, 1);
  assert.strictEqual(p.stops.find((s) => s.key === 'rose villa, test street').stop_name, 'Rose Villa, Test Street');
  assert.strictEqual(p.studentStops.filter((s) => s.stop_key === 'rose villa, test street').length, 3);
  assert.strictEqual(at(p, 4) + at(p, 5) + at(p, 6), '');
});

test('same address with two numbers: one stop, smallest number, reported', () => {
  const p = parse(world());
  assert.strictEqual(p.stops.filter((s) => s.key === 'market gate').length, 1);
  assert.match(at(p, 8), /row 7 is the same but the stop numbers differ.*smallest number \(3\)/);
});

test('blank or non-integer number, blank Pick Up, bad admission, blank route: reported by sheet row, no stop made', () => {
  const p = parse(world());
  assert.match(at(p, 9), /C01007: morning stop number is blank/);
  assert.match(at(p, 10), /C01008: morning stop number is not a whole number/);
  assert.match(at(p, 11), /C01009: morning Pick Up is blank/);
  assert.match(at(p, 12), /not in C0nnnn form/);
  assert.match(at(p, 19), /C01001 appears twice.*also row 3/);
  assert.match(at(p, 20), /C01014: morning route is blank/);
  assert.strictEqual(at(p, 16) + at(p, 17), '');
  const keys = p.stops.map((s) => s.key);
  ['blank number place', 'half number place', 'bad admission place', 'somewhere else', 'no route place', 'ghost road', 'ghost lane']
    .forEach((k) => assert.ok(!keys.includes(k), k));
  assert.deepStrictEqual(p.studentStops.map((s) => s.admission_no),
    ['C01001', 'C01002', 'C01003', 'C01004', 'C01005', 'C01006', 'C01013']);
});

test('a route without an active trip gives one summary line with a count, before the row problems', () => {
  const w = world();
  const p = parse(w);
  assert.deepStrictEqual(p.routeSummaries.map((u) => u.reason), [
    'Route R9: no active morning trip on Transport_Trips, 2 student(s) and their stops not imported',
    'Route R8: no active morning trip on Transport_Trips, 1 student(s) and their stops not imported']);
  assert.strictEqual(at(p, 13) + at(p, 14) + at(p, 15), '');
  const d = call(w, 'gpsImportStops(false)');
  assert.deepStrictEqual(d.unmapped.slice(0, 2), p.routeSummaries);
  assert.strictEqual(d.unmapped_total, p.unmapped.length + 2);
});

test('route summaries survive the report limit', () => {
  const rows = [HDR, SUB];
  for (let i = 0; i < 300; i++) rows.push(kid('C0' + (2000 + i), 'R1', '', 'Place'));
  rows.push(kid('C03000', 'R9', 1, 'Ghost Road'));
  const d = call(world({ students: rows }), 'gpsImportStops(false)');
  assert.strictEqual(d.unmapped.length, 200);
  assert.match(d.unmapped[0].reason, /^Route R9:/);
  assert.strictEqual(d.unmapped_total, 301);
});

test('morning columns chosen by sub-header, not letter case', () => {
  const sw = [HDR, ['', '', '', '', '', 'Afternoon/Evening', '', '', 'Morning', '', ''],
    kid('C01001', 'R1', 1, 'Lake Corner', ['R2', 4, 'x'])];
  // Under the swapped labels there is no Morning "Pick Up" column.
  const p = parse(world(), sw);
  assert.deepStrictEqual(p.missing, ['Morning Pick Up column']);
  assert.strictEqual(p.studentStops.length, 0);
});

test('no student name in any output; no address in any reason', () => {
  const w = world();
  const d = call(w, 'gpsImportStops(false)');
  assert.ok(!/Test Child/.test(JSON.stringify(parse(w)) + JSON.stringify(d)));
  assert.ok(!/\b(place|gate|villa|ghost|corner|somewhere)\b/i.test(d.unmapped.map((u) => u.reason).join('\n')));
  w.g.run('gpsImportStops(true)');
  assert.ok(!/Test Child/.test(JSON.stringify(w.ss.sheets.Student_Trip_Stops.data) + JSON.stringify(w.ss.sheets.Transport_Stops.data)));
});

test('dry run writes nothing; apply twice creates no duplicates; students start notify No', () => {
  const w = world();
  const before = snapshot(w.ss);
  const d = call(w, 'gpsImportStops(false)');
  assert.strictEqual(d.ok, true); assert.strictEqual(d.dry_run, true); assert.strictEqual(d.layout, 'wide_route');
  assert.deepStrictEqual([d.counts.stops_new, d.counts.trip_stops_new, d.counts.student_stops_new], [4, 5, 7]);
  assert.ok(d.notes.includes('afternoon and evening not imported'));
  ['Transport_Stops', 'Trip_Stops', 'Student_Trip_Stops'].forEach((n) => assert.strictEqual(w.rows(n).length, 0));
  assert.deepStrictEqual(snapshot(w.ss).Transport_Stops, before.Transport_Stops);
  const a = call(w, 'gpsImportStops(true)');
  assert.strictEqual(a.applied, true);
  const sizes = () => ['Transport_Stops', 'Trip_Stops', 'Student_Trip_Stops'].map((n) => w.rows(n).length);
  assert.deepStrictEqual(sizes(), [4, 5, 7]);
  assert.ok(w.rows('Student_Trip_Stops').every((r) => r[4] === 'No'));
  const b = call(w, 'gpsImportStops(true)');
  assert.strictEqual(b.counts.stops_new + b.counts.trip_stops_new + b.counts.student_stops_new, 0);
  assert.deepStrictEqual(sizes(), [4, 5, 7]);
  assert.ok(!b.unmapped.some((u) => /none of its new stops|differs/.test(u.reason)));
});

const tripRows = (w) => J(w.rows('Trip_Stops')).filter((r) => r[0] === 'T1M');
const reasons = (d) => d.unmapped.map((u) => u.reason).join('\n');
/** Import `first`, then add `more` to the same tab and import again. */
function rerun(first, more, between) {
  const rows = [HDR, SUB].concat(first);
  const w = world({ students: rows });
  call(w, 'gpsImportStops(true)');
  if (between) between(w);
  const before = tripRows(w);
  rows.push(...more);
  return { w, rows, before, r: call(w, 'gpsImportStops(true)') };
}
const AB = [kid('C01001', 'R1', 1, 'Alpha Road'), kid('C01002', 'R1', 10, 'Bravo Road')];

test('re-run: new stops that would land after stops they precede are not added, none of them', () => {
  const { w, before, r } = rerun(AB, [kid('C01003', 'R1', 3, 'Xray Road'), kid('C01004', 'R1', 5, 'Yankee Road'), kid('C01005', 'R1', 5, 'Yankee Road')]);
  assert.deepStrictEqual(tripRows(w), before);
  assert.strictEqual(r.counts.trip_stops_new, 0);
  assert.match(r.unmapped[0].reason, /^Trip T1M: none of its new stops were added.*S003 \(students C01003\); S004 \(students C01004, C01005\)/);
  assert.ok(!/Road/.test(r.unmapped[0].reason));
});

test('re-run: stops picked up after all existing ones are appended', () => {
  const { w, r } = rerun(AB, [kid('C01003', 'R1', 20, 'Xray Road')]);
  assert.strictEqual(r.counts.trip_stops_new, 1);
  assert.deepStrictEqual(tripRows(w).map((x) => x[1]), [1, 2, 3]);
  assert.strictEqual(r.unmapped.length, 0);
});

test('re-run: a school row after the new stops is fine; a free sequence after it is refused', () => {
  const school = (seq) => (w) => {
    fill(w.ss, 'Transport_Stops', [{ stop_id: 'SCH', stop_name: 'The School', kind: 'school' }]);
    fill(w.ss, 'Trip_Stops', [{ trip_code: 'T1M', sequence: seq, stop_id: 'SCH' }]);
  };
  const more = [kid('C01003', 'R1', 20, 'Xray Road')];
  assert.strictEqual(rerun(AB, more, school(99)).r.counts.trip_stops_new, 1);
  assert.strictEqual(rerun(AB, more, school(2.5)).r.counts.trip_stops_new, 0);
});

test('re-run: a changed child is reported first and the row is left alone', () => {
  const rows = [HDR, SUB].concat(AB, [kid('C01009', 'R9', 1, 'Ghost Road')]);
  const w = world({ students: rows });
  call(w, 'gpsImportStops(true)');
  const before = J(w.rows('Student_Trip_Stops'));
  rows[2] = kid('C01001', 'R1', 1, 'Bravo Road');
  rows[3] = kid('C01002', 'R2', 10, 'Bravo Road');
  const r = call(w, 'gpsImportStops(true)');
  assert.deepStrictEqual(J(w.rows('Student_Trip_Stops')), before);
  assert.match(r.unmapped[0].reason, /^Student C01001: the stop or trip.*differs/);
  assert.match(r.unmapped[1].reason, /^Student C01002: the stop or trip.*differs/);
  assert.match(r.unmapped[2].reason, /^Route R9:/);
  assert.ok(!/Road/.test(reasons(r)));
});

test('two active morning trips on a route: reported, no child of it imported', () => {
  const w = world({ students: [HDR, SUB].concat(AB, [kid('C01003', 'R2', 1, 'Xray Road')]) });
  fill(w.ss, 'Transport_Trips', [{ trip_code: 'T1B', session: 'MORNING_PICKUP', route_no: 'r1', active: 'Yes' }]);
  const d = call(w, 'gpsImportStops(false)');
  assert.deepStrictEqual([d.counts.stops_new, d.counts.student_stops_new], [1, 1]);
  assert.match(d.unmapped[0].reason, /^Route R1: more than one active morning trip.*T1M, T1B.*2 student\(s\)/);
});

test('placeholder, short and over-long Pick Up values are reported and make no stop', () => {
  const long = 'Long Street '.repeat(12);
  const bad = ['"', "''", ',,', '〃', '-', '- do -', 'NA', 'N/A', 'n.a.', 'same', 'Same as above', 'ditto', 'abc', long + 'one', long + 'two'];
  const d = parse(world(), [HDR, SUB].concat(bad.map((b, i) => kid('C0' + (2000 + i), 'R1', 1, b))));
  assert.strictEqual(d.stops.length, 0);
  assert.strictEqual(d.studentStops.length, 0);
  assert.strictEqual(d.unmapped.length, bad.length);
  assert.match(d.unmapped[bad.length - 1].reason, /longer than 120/);
  const ok = parse(world(), [HDR, SUB, kid('C02001', 'R1', 1, 'BHEL'), kid('C02002', 'R1', 2, 'Sameer Nagar'), kid('C02003', 'R1', 3, 'தெற்கு தெரு')]);
  assert.strictEqual(ok.stops.length, 3);
});

test('duplicate admission is reported when one row is on a route with no trip, either way round', () => {
  [['R9', 'R1'], ['R1', 'R9']].forEach((routes) => {
    const p = parse(world(), [HDR, SUB].concat(routes.map((rt) => kid('C01001', rt, 1, 'Alpha Road'))));
    assert.match(at(p, 4), /C01001 appears twice.*also row 3/);
    assert.strictEqual(p.studentStops.length, 1);
  });
});

test('morning group after the afternoon group, header case differing, is still read', () => {
  const p = parse(world(), [
    ['ADMISSION', 'ROUTE NO.', 'STOP NO.', 'PICK UP', 'route no.', 'stop no.', 'pick up'],
    ['', 'Afternoon/Evening', '', '', 'MORNING', '', ''],
    ['C01001', 'R2', 9, 'Wrong Road', 'R1', 4, 'Alpha Road']]);
  assert.deepStrictEqual(p.missing, []);
  assert.deepStrictEqual(trip(p, 'T1M'), [[1, 'alpha road']]);
  assert.strictEqual(p.studentStops.length, 1);
});

test('a child with an old row whose sheet row is now skipped is named at the top', () => {
  const kids = ['C01001', 'C01002', 'C01003', 'C01004', 'C01005', 'C01006'];
  const rows = [HDR, SUB].concat(kids.map((a, i) => kid(a, 'R1', i + 1, 'Road ' + i)));
  const w = world({ students: rows });
  call(w, 'gpsImportStops(true)');
  const before = J(w.rows('Student_Trip_Stops'));
  rows[2] = kid('C01001', 'R9', 1, 'Road 0');    // no active trip
  rows[3] = kid('C01002', 'R1', 2, 'same');      // unusable Pick Up
  rows[4] = kid('C01003', 'R1', '', 'Road 2');   // unusable number
  rows[5] = kid('C01004', '', 4, 'Road 3');      // blank route
  rows[6] = kid('C01005', '', '', '');           // no morning bus now
  const r = call(w, 'gpsImportStops(true)');
  assert.deepStrictEqual(J(w.rows('Student_Trip_Stops')), before);
  assert.match(r.unmapped[0].reason, /^5 student\(s\): old row still active, please check.*could not be imported\): C01001, C01002, C01003, C01004, C01005$/);
  assert.ok(!/Road|C01006/.test(r.unmapped[0].reason));
  // two active trips on the route
  fill(w.ss, 'Transport_Trips', [{ trip_code: 'T1B', session: 'MORNING_PICKUP', route_no: 'R1', active: 'Yes' }]);
  assert.match(call(w, 'gpsImportStops(false)').unmapped[0].reason, /C01006/);
});

test('a child with an old row who left the sheet is counted and named', () => {
  const rows = [HDR, SUB].concat(AB);
  const w = world({ students: rows });
  call(w, 'gpsImportStops(true)');
  rows.pop();
  assert.match(call(w, 'gpsImportStops(false)').unmapped[0].reason, /^1 student\(s\): old row still active.*no longer on the school sheet\): C01002$/);
});

test('renumbered stops already on a trip are reported even with nothing new', () => {
  const rows = [HDR, SUB].concat(AB, [kid('C01003', 'R1', 15, 'Charlie Road')]);
  const w = world({ students: rows });
  call(w, 'gpsImportStops(true)');
  const before = tripRows(w);
  assert.strictEqual(call(w, 'gpsImportStops(false)').unmapped.length, 0);
  rows[2] = kid('C01001', 'R1', 12, 'Alpha Road');   // now after Bravo (10), still before Charlie
  const r = call(w, 'gpsImportStops(true)');
  assert.deepStrictEqual(tripRows(w), before);
  assert.strictEqual(r.counts.trip_stops_new, 0);
  assert.strictEqual(r.unmapped.length, 1);
  assert.match(r.unmapped[0].reason, /^Trip T1M: the order on Trip_Stops does not match.*for stops S001, S002\./);
});

test('duplicate rows are compared with the first valid row, not an earlier placeholder', () => {
  const p = parse(world(), [HDR, SUB,
    kid('C01001', 'R1', 1, 'same'), kid('C01001', 'R1', 2, 'Alpha Road'), kid('C01001', 'R1', 3, 'Bravo Road')]);
  assert.strictEqual(at(p, 4), '');
  assert.match(at(p, 5), /C01001 appears twice.*also row 4/);
});

test('the page shows every line the server returns', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'GpsStopsPage.html'), 'utf8');
  const src = /function renderImport\(res\) \{[\s\S]*?\n    \}\n/.exec(html)[0];
  const node = () => ({ kids: [], appendChild(k) { this.kids.push(k); } });
  const root = node();
  const el = (tag, cls, text) => Object.assign(node(), { tag, text });
  new Function('$', 'el', src + 'return renderImport;')(() => root, el)({
    counts: {}, notes: [], missing_fields: [], unmapped_total: 130,
    unmapped: Array.from({ length: 120 }, (_, i) => ({ row: 0, reason: 'line ' + i })) });
  const items = root.kids.find((k) => k.tag === 'ul').kids;
  assert.strictEqual(items.length, 121);
  assert.strictEqual(items[120].text, 'and 10 more');
});

test('students tab blank: refused with a clear message, nothing written', () => {
  const w = world();
  w.set('stop_import_students_tab', '');
  [false, true].forEach((apply) => {
    const d = call(w, 'gpsImportStops(' + apply + ')');
    assert.strictEqual(d.ok, false);
    assert.match(d.error, /stop_import_students_tab/);
  });
  assert.strictEqual(w.rows('Transport_Stops').length, 0);
});

test('only the Students tab is read, with one getValues call', () => {
  const w = world();
  tab.reads = 0;
  assert.strictEqual(call(w, 'gpsImportStops(false)').ok, true);
  assert.strictEqual(tab.reads, 1);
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
  w2.set('stop_import_sheet_tab', 'Students');
  w2.set('stop_import_layout', 'long');
  const map = w2.ss.sheets.Stop_Import_Map;
  map.data.forEach((row) => { if (row[0] === 'stop_name') row[1] = 'Route No.'; });
  const d = call(w2, 'gpsImportStops(false)');
  assert.strictEqual(d.ok, true); assert.strictEqual(d.layout, 'long');
});

test('12,000-row students fixture parses fast', () => {
  const w = world();
  const rows = [HDR, SUB];
  let adm = 1000;
  for (let i = 0; i < 12000; i++) rows.push(i % 4 === 0 ? ['', '', '', '', '', '', '', '', '', '', ''] : kid('C0' + adm++, 'R1', 1 + (i % 45), 'Place ' + (i % 300)));
  const t0 = Date.now();
  const p = parse(w, rows);
  const ms = Date.now() - t0;
  assert.strictEqual(p.studentStops.length, 9000);
  assert.strictEqual(p.tripStops.length, p.stops.length);
  assert.ok(ms < 1500, 'took ' + ms + ' ms');
});

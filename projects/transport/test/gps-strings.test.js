'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadGas, makeSpreadsheet } = require('./gas-stubs');

const J = (x) => JSON.parse(JSON.stringify(x));
const LANGS = ['en', 'ta', 'ta-Latn'];
const EVENTS = ['bus_reached_school', 'bus_left_school', 'bus_approaching', 'bus_at_previous_stop'];
const G = (ss) => loadGas(['GpsSetup.js'], ss ? { ss } : undefined);
const rowsOf = (g) => J(g.run('GPS_NOTIFY_STRINGS'));
const run = (g) => g.run('setupGpsTabs_(SpreadsheetApp.getActiveSpreadsheet())');
const ph = (g, t) => J(g.sandbox.gpsStringPlaceholders_(t));

test('strings: all four event types, all three languages, none blank', () => {
  const rows = rowsOf(G());
  assert.deepStrictEqual(rows.map((r) => r.key), EVENTS);
  rows.forEach((r) => LANGS.forEach((l) => assert.ok(String(r[l]).trim().length > 10, r.key + ' ' + l)));
});

test('strings: placeholder parity, every language has exactly the same set per key', () => {
  const g = G();
  rowsOf(g).forEach((r) => {
    const en = ph(g, r.en);
    assert.ok(en.length >= 4, r.key);
    LANGS.forEach((l) => assert.deepStrictEqual(ph(g, r[l]), en, r.key + ' ' + l));
  });
});

test('strings: expected placeholder sets per event', () => {
  const g = G();
  const by = {}; rowsOf(g).forEach((r) => { by[r.key] = ph(g, r.en); });
  const base = ['Bus', 'Date', 'Session', 'Time'];
  assert.deepStrictEqual(by.bus_reached_school, base);
  assert.deepStrictEqual(by.bus_left_school, base);
  assert.deepStrictEqual(by.bus_approaching, ['Bus', 'Date', 'ETA', 'Session', 'Time']);
  assert.deepStrictEqual(by.bus_at_previous_stop, ['Bus', 'Date', 'ETA', 'Previous Stop', 'Session', 'Time']);
});

test('strings: parity check itself catches a mismatch', () => {
  const g = G();
  assert.notDeepStrictEqual(ph(g, 'Bus {{Bus}} at {{Time}}'), ph(g, 'Bus {{Bus}} at {{Date}}'));
  assert.deepStrictEqual(ph(g, '{{Bus}} {{ Bus }} {{Time}}'), ['Bus', 'Time']);
});

test('strings: no URL, no student placeholder, no child wording, no stray braces', () => {
  const g = G();
  rowsOf(g).forEach((r) => LANGS.forEach((l) => {
    const t = r[l], where = r.key + ' ' + l;
    assert.ok(!/https?:|www\.|:\/\/|\.(com|in|org|edu|net)\b/i.test(t), 'URL in ' + where);
    ph(g, t).forEach((p) => assert.ok(!/student|child|admission|name|roster/i.test(p), 'identity placeholder ' + p + ' in ' + where));
    assert.ok(!/\b(your child|your son|your daughter|boarded)\b/i.test(t), 'child wording in ' + where);
    assert.strictEqual(t.replace(/\{\{[^{}]*\}\}/g, '').match(/[{}]/g), null, 'stray brace in ' + where);
    assert.ok(!/\n/.test(t), 'multi-line in ' + where);
  }));
});

test('strings: the student\'s own stop is never named (only {{Previous Stop}} may name a stop)', () => {
  const g = G();
  rowsOf(g).forEach((r) => LANGS.forEach((l) => {
    ph(g, r[l]).forEach((p) => { if (/stop/i.test(p)) assert.strictEqual(p + r.key, 'Previous Stop' + 'bus_at_previous_stop'); });
  }));
});

test('strings: setup seeds Notify_Strings with all rows and the review note', () => {
  const ss = makeSpreadsheet(); const g = G(ss); run(g);
  const d = ss.sheets.Notify_Strings.data;
  assert.deepStrictEqual(d[0], ['key', 'en', 'ta', 'ta-Latn', 'notes']);
  assert.strictEqual(d.length, 1 + 4);
  d.slice(1).forEach((r) => {
    assert.ok(EVENTS.includes(r[0]));
    assert.ok(r[4].startsWith('NEEDS native-speaker review before parents see it'));
  });
});

test('strings: seeding twice adds nothing', () => {
  const ss = makeSpreadsheet(); const g = G(ss); run(g);
  const before = JSON.stringify(ss.sheets.Notify_Strings.data);
  run(g); run(G(ss));
  assert.strictEqual(JSON.stringify(ss.sheets.Notify_Strings.data), before);
});

test('strings: an edited cell survives a re-run, and only missing keys are added', () => {
  const ss = makeSpreadsheet(); const g = G(ss); run(g);
  const sh = ss.sheets.Notify_Strings;
  sh.data[1][2] = 'EDITED TAMIL';          // bus_reached_school, ta
  sh.data[1][1] = 'Edited English {{Bus}}';
  sh.data.splice(3, 1);                    // person deleted bus_approaching
  run(g);
  assert.strictEqual(sh.data[1][2], 'EDITED TAMIL');
  assert.strictEqual(sh.data[1][1], 'Edited English {{Bus}}');
  assert.deepStrictEqual(sh.data.slice(1).map((r) => r[0]).sort(), EVENTS.slice().sort());
  assert.strictEqual(sh.data.length, 5);
});

test('strings: a tab with reordered columns is filled by header name', () => {
  const ss = makeSpreadsheet();
  const t = ss.insertSheet('Notify_Strings');
  t.data = [['notes', 'key', 'ta-Latn', 'ta', 'en']];
  run(G(ss));
  const r = t.data[1], h = t.data[0], col = (n) => h.indexOf(n);
  assert.strictEqual(r[col('key')], 'bus_reached_school');
  assert.ok(/^Bus \{\{Bus\}\}/.test(r[col('en')]));
  assert.ok(r[col('notes')].startsWith('NEEDS native-speaker review'));
});

'use strict';
// Apps Script refuses two files with the same name but different extensions (e.g. X.js and X.html).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('no .js and .html file share a base name', () => {
  const dir = path.join(__dirname, '..');
  const seen = {};
  const dupes = [];
  fs.readdirSync(dir).forEach((f) => {
    const m = /^(.+)\.(js|html)$/.exec(f);
    if (!m) return;
    if (seen[m[1]]) dupes.push(m[1]);
    seen[m[1]] = true;
  });
  assert.deepStrictEqual(dupes, []);
});

'use strict';
// TEST DOUBLE ONLY. In-memory stand-in for the Firebase Admin SDK so the real
// functions/index.js can run without a network or a Firebase project.
const Module = require('node:module');
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
let data = {};
const watchers = new Set();
const parts = (p) => p.split('/').filter(Boolean);
const read = (p) => parts(p).reduce((n, k) => (n == null ? null : n[k] ?? null), data);
function prune(v) {
  if (v === null || typeof v !== 'object') return v;
  for (const k of Object.keys(v)) { v[k] = prune(v[k]); if (v[k] === null) delete v[k]; }
  return Object.keys(v).length ? v : null;
}
function write(path, value) {
  const keys = parts(path);
  let node = data;
  keys.slice(0, -1).forEach((k) => { node = node[k] ||= {}; });
  const v = prune(clone(value));
  if (v === null) delete node[keys.at(-1)]; else node[keys.at(-1)] = v;
  data = prune(data) || {};
  watchers.forEach((w) => w(path));
}
const snap = (v) => ({ val: () => clone(v), exists: () => v != null });
const ref = (path) => ({
  get: async () => snap(read(path)),
  set: async (v) => write(path, v),
  remove: async () => write(path, null),
  orderByChild() { return this; },
  limitToFirst() { return this; },
  async transaction(fn) {
    const next = fn(clone(read(path)));
    if (next === undefined) return { committed: false, snapshot: snap(read(path)) };
    write(path, next);
    return { committed: true, snapshot: snap(read(path)) };
  },
});
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const triggers = [];
const fakes = {
  'firebase-admin/app': { initializeApp() {} },
  'firebase-admin/database': { getDatabase: () => ({ ref }) },
  'firebase-functions/v2/https': { onCall: (h) => h, HttpsError },
  'firebase-functions/v2/database': { onValueWritten: (_, h) => { triggers.push(h); return h; } },
  'firebase-functions/v2': { setGlobalOptions() {} },
};
const load = Module._load;
Module._load = function (request, ...rest) { return fakes[request] || load.call(this, request, ...rest); };

module.exports = { read, write, watchers, triggers, reset: () => { data = {}; } };

"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { datelineHealth } = require("../index.js");

async function call(method) {
  const result = { headers: {} };
  const response = {
    set(key, value) { result.headers[key] = value; return this; },
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; }
  };
  await datelineHealth({ method }, response);
  return result;
}

test("GET returns only a health flag, without caching", async () => {
  assert.deepEqual(await call("GET"), {
    headers: { "Cache-Control": "no-store" }, status: 200, body: { ok: true }
  });
});

test("POST is rejected", async () => {
  assert.equal((await call("POST")).status, 405);
  assert.equal((await call("POST")).headers.Allow, "GET");
});

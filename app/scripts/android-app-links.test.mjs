import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const config = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const path = '/.well-known/assetlinks.json';
test('Android association is served as static JSON without relaxing hidden-file exclusions', () => {
  const hosting = config.hosting;
  assert.ok(hosting.ignore.includes('**/.*'));
  const rule = hosting.rewrites.find(rule => rule.source === path);
  assert.equal(rule.destination, '/assets/android/assetlinks.json');
  assert.ok(!hosting.redirects?.some(rule => rule.source === path));
  const headers = hosting.headers.find(rule => rule.source === path).headers;
  assert.equal(headers.find(header => header.key === 'Content-Type').value, 'application/json');
  const statements = JSON.parse(readFileSync(new URL('../public' + rule.destination, import.meta.url), 'utf8'));
  assert.equal(statements.length, 1);
  const [statement] = statements;
  assert.deepEqual(statement.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(statement.target.namespace, 'android_app');
  assert.equal(statement.target.package_name, 'com.dasseviatechnologies.sevenfortwo');
  assert.equal(statement.target.sha256_cert_fingerprints.length, 1);
  assert.match(statement.target.sha256_cert_fingerprints[0], /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFirebaseConnectivity } from '../public/utils/firebase/connectivity.mjs';

const config = { projectId: 'dateline-bb0ff', apiKey: 'test-key' };
function mock(...responses) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  };
  return { calls, fetcher };
}
const response = (data, status = 200) => ({
  ok: status === 200, status, async json() { return data; }
});

test('checks Hosting and Firebase Auth without including cookies', async () => {
  const m = mock(response(config), response({ authorizedDomains: [] }));
  assert.match(await checkFirebaseConnectivity(m.fetcher), /^Passed:/);
  assert.equal(m.calls[0].url, '/__/firebase/init.json');
  assert.equal(m.calls[1].url.origin, 'https://identitytoolkit.googleapis.com');
  assert.equal(m.calls[1].url.pathname, '/v1/projects');
  assert.equal(m.calls[1].options.credentials, 'omit');
});
test('stops before calling Auth with the wrong project', async () => {
  const m = mock(response({ ...config, projectId: 'not-dateline' }));
  assert.match(await checkFirebaseConnectivity(m.fetcher), /expected Dateline/);
  assert.equal(m.calls.length, 1);
});
test('reports Auth errors without exposing response contents', async () => {
  const m = mock(response(config), response({ error: 'not shown' }, 403));
  assert.equal(await checkFirebaseConnectivity(m.fetcher), 'Firebase Hosting passed. Authentication returned HTTP 403.');
});
test('handles a missing Hosting configuration or failed connection', async () => {
  const m = mock(new Error('failed'));
  assert.match(await checkFirebaseConnectivity(m.fetcher), /Couldn’t load/);
  assert.equal(m.calls.length, 1);
});
test('does not treat a malformed Auth response as success', async () => {
  const m = mock(response(config), response({}));
  assert.match(await checkFirebaseConnectivity(m.fetcher), /could not be completed/);
});

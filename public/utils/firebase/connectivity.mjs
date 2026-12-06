const authConfigEndpoint = 'https://identitytoolkit.googleapis.com/v1/projects';
const expectedProject = 'dateline-bb0ff';

export async function checkFirebaseConnectivity(fetcher = globalThis.fetch) {
  const options = { cache: 'no-store', signal: AbortSignal.timeout(10000) };
  let config;
  try {
    const response = await fetcher('/__/firebase/init.json', options);
    if (!response.ok) throw new Error('Hosting configuration unavailable');
    config = await response.json();
  } catch {
    return 'Couldn’t load the Firebase Hosting configuration. Check your connection and try again.';
  }
  if (config?.projectId !== expectedProject || typeof config.apiKey !== 'string' || !config.apiKey) {
    return 'The page did not find the expected Dateline Firebase configuration.';
  }

  try {
    const url = new URL(authConfigEndpoint);
    url.searchParams.set('key', config.apiKey);
    const response = await fetcher(url, { ...options, credentials: 'omit' });
    if (!response.ok) {
      return 'Firebase Hosting passed. Authentication returned HTTP ' + response.status + '.';
    }
    const body = await response.json();
    if (!Array.isArray(body?.authorizedDomains)) throw new Error('Unexpected Firebase Auth response');
    return 'Passed: Dateline Firebase Hosting and Authentication both responded.';
  } catch {
    return 'Firebase Hosting passed, but the Authentication check could not be completed.';
  }
}

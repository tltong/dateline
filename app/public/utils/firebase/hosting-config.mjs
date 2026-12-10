// Runtime web configuration, never a service-account credential.
async function readHostingJson(fetcher, url) {
  // Give each request its own deadline, including reading the response body.
  // AbortController also works on browsers without AbortSignal.timeout().
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetcher(url, {cache:'no-store',signal:controller.signal});
    return response.ok ? await response.json() : null;
  } finally {
    clearTimeout(timer);
  }
}
export async function getHostedFirebaseConfig(fetcher) {
  try {
    const release = await readHostingJson(fetcher, '/dateline-release.json');
    if (release?.enabled !== true || !/^[a-z][a-z0-9-]{4,29}$/.test(release.firebaseProject ?? '')) return null;
    const config = await readHostingJson(fetcher, '/__/firebase/init.json');
    if (config?.projectId !== release.firebaseProject ||
        !['apiKey','authDomain','appId','storageBucket'].every(key => typeof config[key] === 'string' && config[key].length > 0)) return null;
    return config;
  } catch {
    return null;
  }
}

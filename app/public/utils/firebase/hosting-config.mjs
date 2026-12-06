// Runtime web configuration, never a service-account credential.
export async function getHostedFirebaseConfig(fetcher) {
  try {
    const options = {cache:'no-store',signal:AbortSignal.timeout(5000)};
    const gate = await fetcher('/dateline-release.json',options);
    if (!gate.ok) return null;
    const release = await gate.json();
    if (release.enabled !== true || !/^[a-z][a-z0-9-]{4,29}$/.test(release.firebaseProject ?? '')) return null;
    const source = await fetcher('/__/firebase/init.json',options);
    if (!source.ok) return null;
    const config = await source.json();
    if (config.projectId !== release.firebaseProject ||
        !['apiKey','authDomain','appId','storageBucket'].every(key => typeof config[key] === 'string' && config[key].length > 0)) return null;
    return config;
  } catch {
    return null;
  }
}

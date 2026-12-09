#!/usr/bin/env python3
"""Create one fixed, private, no-data function, or verify the canary already exists."""
import importlib.util
import io
import json
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('release', HERE / 'dateline-functions-ci.py')
ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ci)
FN = 'dateline-ci-create-canary'
PATH = ci.FUNCTIONS + '/' + FN
RUNTIME = 'dateline-ci-canary-runtime@' + ci.PROJECT + '.iam.gserviceaccount.com'
BUILD = 'dateline-ci-canary-builder@' + ci.PROJECT + '.iam.gserviceaccount.com'
LABELS = {'dateline-purpose': 'private-create-canary'}
ENV = {'DATELINE_CANARY': 'keyless-create'}
LIMITED = {'minInstanceCount': 0, 'maxInstanceCount': 1, 'timeoutSeconds': 10}

def package():
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('package.json', json.dumps({
            'name': FN, 'version': '1.0.0', 'main': 'index.js',
            'engines': {'node': '22'},
            'dependencies': {'@google-cloud/functions-framework': '3.4.6'}
        }))
        z.writestr('index.js', "exports.canary = (_, res) => res.status(200).send('Dateline canary');\n")
    return out.getvalue()

def body(source):
    return {
        'name': PATH, 'environment': 'GEN_2', 'labels': LABELS,
        'buildConfig': {'runtime': 'nodejs22', 'entryPoint': 'canary',
                        'serviceAccount': f'projects/{ci.PROJECT}/serviceAccounts/{BUILD}',
                        'source': {'storageSource': source}},
        'serviceConfig': {'serviceAccountEmail': RUNTIME, 'environmentVariables': ENV,
                          'ingressSettings': 'ALLOW_INTERNAL_ONLY', **LIMITED}
    }

def mode(path):
    obj = json.loads(path.read_text())
    if obj not in ({'mode': 'verify'}, {'mode': 'create'}, {'mode': 'diagnose'}):
        raise ci.ReleaseError('Only the fixed canary mode is permitted.')
    return obj['mode']

def observe(f):
    service, build = f.get('serviceConfig', {}), f.get('buildConfig', {})
    accounts = (ci.PROJECT, ci.NUMBER)
    checks = (f.get('name') in tuple(f'projects/{p}/locations/{ci.REGION}/functions/{FN}' for p in accounts),
              f.get('state') == 'ACTIVE', f.get('environment') == 'GEN_2',
              f.get('labels', {}).get('dateline-purpose') == LABELS['dateline-purpose'],
              f.get('eventTrigger') is None,
              service.get('serviceAccountEmail') == RUNTIME,
              service.get('ingressSettings') == 'ALLOW_INTERNAL_ONLY',
              service.get('maxInstanceCount') == 1, service.get('timeoutSeconds') == 10,
              service.get('minInstanceCount', 0) == 0,
              not service.get('secretEnvironmentVariables'), not service.get('secretVolumes'),
              service.get('environmentVariables', {}).get('DATELINE_CANARY') == ENV['DATELINE_CANARY'],
              build.get('runtime') == 'nodejs22', build.get('entryPoint') == 'canary',
              build.get('serviceAccount') in tuple(f'projects/{p}/serviceAccounts/{BUILD}' for p in accounts))
    if not all(checks):
        raise ci.ReleaseError('Unexpected canary configuration. No change was made by verification.')
    req = urllib.request.Request(f'https://{ci.REGION}-{ci.PROJECT}.cloudfunctions.net/{FN}')
    try:
        with ci.OPENER.open(req, timeout=20):
            pass
    except urllib.error.HTTPError as exc:
        # Internal-only ingress can return 404 from outside the service perimeter.
        if exc.code in (401, 403, 404):
            print(f'Canary active, exact configuration verified; external HTTP access blocked ({exc.code}).', flush=True)
            return
    raise ci.ReleaseError('Unexpected external accessibility; inspect the private canary.')

def run(args):
    if len(args) != 1:
        raise ci.ReleaseError('Pass a canary manifest path.')
    action = mode(pathlib.Path(args[0]))
    token = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
    if not token:
        raise ci.ReleaseError('No Google Cloud authentication.')
    if action == 'diagnose':
        result = ci.api(token, 'GET', 'projects/dateline-bb0ff/locations/asia-southeast1/operations/operation-1796831828944-6623582e2a6b7-155d5e66-5e0813a5')
        error = result.get('error', {})
        message = re.sub(r'https?://[^\s]+', '[link removed]', str(error.get('message', '')))
        message = re.sub(r'[\x00-\x1f\x7f]', ' ', message)
        print(f'Canary operation status: done={result.get("done")}, code={error.get("code")}; {message[:900]}')
        return
    try:
        existing = ci.api(token, 'GET', PATH)
    except ci.ReleaseError as exc:
        if str(exc) != 'GET cloudfunctions.googleapis.com returned HTTP 404':
            raise
    else:
        observe(existing)
        return
    if action == 'verify':
        print('Canary does not exist. Verify mode makes no changes.')
        return
    source = ci.put_source(token, package())
    response = ci.api(token, 'POST', ci.FUNCTIONS + '?' + urllib.parse.urlencode({'functionId': FN}), body(source))
    name = response.get('name', '')
    if not any(re.fullmatch(rf'projects/{re.escape(p)}/locations/{ci.REGION}/operations/[A-Za-z0-9_-]+', name) for p in (ci.PROJECT, ci.NUMBER)):
        raise ci.ReleaseError('Unexpected operation name. Inspect Google Cloud before retrying.')
    print('Canary creation submitted.', flush=True)
    for _ in range(100):
        operation = ci.api(token, 'GET', name)
        if operation.get('done'):
            if operation.get('error'):
                code = operation['error'].get('code', 'unknown')
                raise ci.ReleaseError(f'Canary failed: operation {name}, code {code}.')
            observe(ci.api(token, 'GET', PATH))
            return
        time.sleep(5)
    raise ci.ReleaseError(f'Canary operation still running: {name}. Inspect before retrying.')

if __name__ == '__main__':
    try:
        run(sys.argv[1:])
    except (ci.ReleaseError, OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(f'Dateline canary stopped: {exc}', file=sys.stderr)
        sys.exit(1)

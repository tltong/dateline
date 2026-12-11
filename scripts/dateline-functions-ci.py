#!/usr/bin/env python3
"""Dateline Gen2 source-only releases. No function creation/deletion or IAM changed in CI."""
import concurrent.futures as futures
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

PROJECT = 'dateline-bb0ff'
NUMBER = '133153428389'
REGION = 'asia-southeast1'
PARENT = f'projects/{PROJECT}/locations/{REGION}'
FUNCTIONS = f'{PARENT}/functions'
RUNTIME = f'dateline-app-runtime@{PROJECT}.iam.gserviceaccount.com'
BUILD = f'dateline-ci-builder@{PROJECT}.iam.gserviceaccount.com'
DEPLOYER = f'dateline-ci-functions@{PROJECT}.iam.gserviceaccount.com'
UPDATE_ROLE = f'projects/{PROJECT}/roles/datelineCiFunctionUpdate'
API = 'https://cloudfunctions.googleapis.com/v2/'
ROOT = pathlib.Path(__file__).resolve().parents[1]
SAFE_ID = re.compile(r'[A-Za-z][A-Za-z0-9_]{0,62}\Z')
INVOKE = ('getMyOnboarding', 'stripeWebhook')

class ReleaseError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

OPENER = urllib.request.build_opener(NoRedirect)
def request(method, url, data=None, headers=None):
    try:
        with OPENER.open(urllib.request.Request(url, data=data, method=method, headers=headers or {}), timeout=45) as res:
            return res.read()
    except urllib.error.HTTPError as exc:
        # Never print a signed URL, OAuth token, secret or full API response.
        raise ReleaseError(f'{method} {urllib.parse.urlsplit(url).hostname} returned HTTP {exc.code}') from None

def api(token, method, resource, body=None):
    payload = json.dumps(body).encode() if body is not None else None
    headers = {'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'}
    return json.loads(request(method, API + resource, payload, headers))

def assert_app(item):
    name = item.get('name', '')
    fn = name.rsplit('/',1)[-1]
    valid_prefix = any(name == f'projects/{project}/locations/{REGION}/functions/{fn}' for project in (PROJECT, NUMBER))
    if not (valid_prefix and SAFE_ID.fullmatch(fn) and fn != 'datelineHealth'
            and item.get('environment') == 'GEN_2'
            and item.get('labels', {}).get('firebase-functions-codebase') == 'dateline-app'
            and item.get('serviceConfig', {}).get('serviceAccountEmail') == RUNTIME
            and item.get('buildConfig', {}).get('runtime') == 'nodejs22'):
        raise ReleaseError('Refusing a function outside the Dateline app codebase/runtime.')
    return fn

def manifest(path):
    obj = json.loads(path.read_text())
    if set(obj) != {'mode', 'functions', 'request'} or obj['mode'] not in ('verify', 'release'):
        raise ReleaseError('Invalid release manifest.')
    ids = obj['functions']
    if not isinstance(ids, list) or not 1 <= len(ids) <= 24 or any(not isinstance(x, str) or not SAFE_ID.fullmatch(x) or x == 'datelineHealth' for x in ids) or len(set(ids)) != len(ids):
        raise ReleaseError('List 1–24 unique Dateline app function names, never datelineHealth.')
    if not isinstance(obj['request'], str) or not obj['request'].strip() or len(obj['request']) > 200:
        raise ReleaseError('A short release reason is required.')
    return obj

def zip_source(*, require_probe=False):
    paths = subprocess.check_output(['git','ls-files','-z','--','app/functions'], cwd=ROOT).decode().split('\0')
    data = io.BytesIO()
    names = set()
    with zipfile.ZipFile(data, 'w', compression=zipfile.ZIP_DEFLATED) as zipped:
        for path in filter(None, paths):
            src = ROOT / path
            rel = src.relative_to(ROOT / 'app/functions')
            if rel.parts[0] in ('test','tests') or any(part.startswith('.') or part == 'node_modules' for part in rel.parts):
                continue
            if src.is_symlink() or not src.is_file() or rel.suffix.lower() not in ('.js','.cjs','.mjs','.json'):
                raise ReleaseError(f'Unexpected source file: {rel}')
            zipped.write(src, rel.as_posix())
            names.add(rel.as_posix())
        if require_probe:
            rel = 'utils/video/ffprobe'
            probe = ROOT / 'app/functions' / rel
            if probe.is_symlink() or not probe.is_file() or not os.access(probe, os.X_OK):
                raise ReleaseError('Build the Dateline video probe before archiving.')
            zipped.write(probe, rel)
    if not {'index.js','package.json','package-lock.json'}.issubset(names):
        raise ReleaseError('Missing Functions package in deployment archive.')
    return data.getvalue()

def put_source(token, archive):
    out = api(token,'POST',FUNCTIONS+':generateUploadUrl',{})
    url = urllib.parse.urlsplit(out['uploadUrl'])
    if url.scheme != 'https' or url.hostname not in ('storage.googleapis.com','storage-upload.googleapis.com') or url.username or url.password:
        raise ReleaseError('Unexpected signed upload destination.')
    request('PUT',out['uploadUrl'],archive,{'Content-Type':'application/zip'})
    source = out['storageSource']
    if not source.get('bucket') or not source.get('object'):
        raise ReleaseError('Missing staged build source.')
    return source

def deployment_patch(item, source):
    return {'name':item['name'],'buildConfig':{'source':{'storageSource':source},
        'serviceAccount':f'projects/{PROJECT}/serviceAccounts/{BUILD}'}}

def preflight(token, names):
    deployed = []
    for name in names:
        path = FUNCTIONS + '/' + name
        f = api(token,'GET',path)
        if assert_app(f) != name or f.get('state') != 'ACTIVE':
            raise ReleaseError(f'{name} is not an active Dateline app function.')
        allowed = api(token,'POST',path+':testIamPermissions',{'permissions':['cloudfunctions.functions.update']})
        if 'cloudfunctions.functions.update' not in allowed.get('permissions',[]):
            raise ReleaseError(f'CI has no update permission for {name}.')
        deployed.append(f)
    return deployed

def function_snapshot(f):
    service = f.get('serviceConfig',{})
    return (f.get('labels'),f.get('eventTrigger'),f.get('buildConfig',{}).get('entryPoint'),
        {k:service.get(k) for k in ('serviceAccountEmail','environmentVariables','secretEnvironmentVariables',
            'ingressSettings','maxInstanceCount','minInstanceCount','timeoutSeconds','availableMemory','availableCpu')})

def release_one(token, f, source):
    name = assert_app(f)
    path = FUNCTIONS + '/' + name
    mask = urllib.parse.urlencode({'updateMask':'buildConfig.source.storageSource,buildConfig.serviceAccount'})
    op = api(token,'PATCH',path+'?'+mask,deployment_patch(f,source))
    operation = op.get('name','')
    if not any(operation.startswith(f'projects/{p}/locations/{REGION}/operations/') for p in (PROJECT,NUMBER)):
        raise ReleaseError(f'{name} returned an invalid operation.')
    for _ in range(90):
        result = api(token,'GET',operation)
        if result.get('done'):
            if result.get('error'):
                raise ReleaseError(f'{name} build failed (operation {operation.rsplit("/",1)[-1]}).')
            after = api(token,'GET',path)
            if assert_app(after)!=name or after.get('state')!='ACTIVE' or function_snapshot(f)!=function_snapshot(after):
                raise ReleaseError(f'{name} post-deploy configuration check failed.')
            print(f'{name}: active; runtime configuration unchanged', flush=True)
            return
        time.sleep(5)
    raise ReleaseError(f'Timed out waiting for {name}; inspect its operation before retrying.')

def grant_existing(token):
    page = None
    items = []
    while True:
        options = '?' + urllib.parse.urlencode({'pageSize':100, **({'pageToken':page} if page else {})})
        response = api(token,'GET',FUNCTIONS+options)
        items += [i for i in response.get('functions',[]) if i.get('labels',{}).get('firebase-functions-codebase')=='dateline-app']
        page = response.get('nextPageToken')
        if not page:
            break
    if not items:
        raise ReleaseError('No existing Dateline app functions found.')
    for f in items:
        assert_app(f)
    member = f'serviceAccount:{DEPLOYER}'
    for f in items:
        path = f['name']
        policy = api(token,'GET',path+':getIamPolicy?options.requestedPolicyVersion=3')
        bindings = policy.setdefault('bindings',[])
        binding = next((b for b in bindings if b['role']==UPDATE_ROLE and not b.get('condition')),None)
        if binding is not None:
            if member in binding['members']:
                continue
            binding['members'].append(member)
        else:
            bindings.append({'role':UPDATE_ROLE,'members':[member]})
        api(token,'POST',path+':setIamPolicy',{'policy':policy})
        print(f'{assert_app(f)}: CI source update granted',flush=True)

def run(argv):
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    if not token:
        raise ReleaseError('No authenticated Google Cloud session.')
    if argv == ['grant-existing']:
        grant_existing(token)
        return
    if len(argv)!=1:
        raise ReleaseError('Pass a release manifest path.')
    m=manifest(pathlib.Path(argv[0]))
    deployed=preflight(token,m['functions'])
    if m['mode']=='verify':
        print('Keyless CI can read and update the requested app functions. No Functions were deployed.')
        return
    source=put_source(token,zip_source(require_probe=True))
    # Limit parallel builds. Preserve an accurate partial result if a build fails.
    with futures.ThreadPoolExecutor(max_workers=3) as pool:
        running=[pool.submit(release_one,token,f,source) for f in deployed]
        failures=[]
        for task in futures.as_completed(running):
            try:
                task.result()
            except ReleaseError as exc:
                failures.append(str(exc))
        if failures:
            raise ReleaseError('; '.join(failures))

if __name__ == '__main__':
    try:
        run(sys.argv[1:])
    except (ReleaseError, ValueError, OSError, subprocess.CalledProcessError) as exc:
        print(f'Dateline release stopped: {exc}',file=sys.stderr)
        sys.exit(1)

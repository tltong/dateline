#!/usr/bin/env python3
"""Create a new Dateline Gen2 HTTP function; never PATCH or DELETE a function."""
import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

spec = importlib.util.spec_from_file_location('release', pathlib.Path(__file__).with_name('dateline-functions-ci.py'))
ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ci)
BUILDER = f'dateline-ci-new-builder@{ci.PROJECT}.iam.gserviceaccount.com'
PROJECTS = (ci.PROJECT, ci.NUMBER)
PREFIX = 'dateline-api-'
NAME = re.compile(r'dateline-api-[a-z0-9]+(?:-[a-z0-9]+)*\Z')
KEY = re.compile(r'DATELINE_FEATURE_[A-Z][A-Z0-9_]{0,47}\Z')
VALUE = re.compile(r'[A-Za-z0-9._-]{1,80}\Z')
RUN_API = 'https://run.googleapis.com/v2/'

def manifest(path):
    m = json.loads(path.read_text())
    if m == {'mode': 'verify'}:
        return m
    if not isinstance(m, dict) or set(m) != {'mode','name','entryPoint','access','settings'} or m['mode'] != 'create':
        raise ci.ReleaseError('Unknown release manifest fields or mode.')
    if not isinstance(m['name'], str) or not NAME.fullmatch(m['name']) or len(m['name']) > 49:
        raise ci.ReleaseError('New infrastructure names must use the dateline-api- prefix.')
    if not isinstance(m['entryPoint'], str) or not ci.SAFE_ID.fullmatch(m['entryPoint']) or m['entryPoint'] == 'datelineHealth':
        raise ci.ReleaseError('Invalid entry point.')
    if m['access'] not in ('internal','firebase-callable'):
        raise ci.ReleaseError('Allowed access: internal or firebase-callable.')
    if not isinstance(m['settings'],dict) or len(m['settings'])>10 or any(
        not KEY.fullmatch(k) or re.search(r'SECRET|PASSWORD|TOKEN|CREDENTIAL|KEY',k)
        or not isinstance(v,str) or not VALUE.fullmatch(v) for k,v in m['settings'].items()):
        raise ci.ReleaseError('Settings must be short, non-secret DATELINE_FEATURE_* values.')
    return m

def body(m, source):
    return {'name':ci.FUNCTIONS+'/'+m['name'],'environment':'GEN_2',
            'labels':{'firebase-functions-codebase':'dateline-app','dateline-provisioner':'ci-create'},
            'buildConfig':{'runtime':'nodejs22','entryPoint':m['entryPoint'],
                'serviceAccount':f'projects/{ci.PROJECT}/serviceAccounts/{BUILDER}',
                'source':{'storageSource':source}},
            'serviceConfig':{'serviceAccountEmail':ci.RUNTIME,
                'environmentVariables':{'MEDIA_BUCKET':ci.PROJECT+'.firebasestorage.app','DATELINE_RUNTIME_ACCOUNT':ci.RUNTIME,**m['settings']},
                'ingressSettings':'ALLOW_INTERNAL_ONLY' if m['access']=='internal' else 'ALLOW_ALL',
                'minInstanceCount':0,'maxInstanceCount':4,'timeoutSeconds':60}}

def assert_created(f, m):
    expected = body(m, {})
    service, build = f.get('serviceConfig', {}), f.get('buildConfig', {})
    target = m['name']
    if not (
        f.get('name') in [f'projects/{p}/locations/{ci.REGION}/functions/{target}' for p in PROJECTS]
        and f.get('environment')=='GEN_2' and f.get('state')=='ACTIVE' and not f.get('eventTrigger')
        and all(f.get('labels',{}).get(k)==v for k,v in expected['labels'].items())
        and build.get('entryPoint')==m['entryPoint'] and build.get('runtime')=='nodejs22'
        and build.get('serviceAccount') in [f'projects/{p}/serviceAccounts/{BUILDER}' for p in PROJECTS]
        and all(service.get(k,0 if k=='minInstanceCount' else None)==v for k,v in expected['serviceConfig'].items() if k!='environmentVariables')
        and all(service.get('environmentVariables',{}).get(k)==v for k,v in expected['serviceConfig']['environmentVariables'].items())
        and not service.get('secretEnvironmentVariables') and not service.get('secretVolumes')
    ):
        raise ci.ReleaseError('Created function did not match the expected runtime configuration.')
    linked = service.get('service','')
    if linked not in [f'projects/{p}/locations/{ci.REGION}/services/{target}' for p in PROJECTS]:
        raise ci.ReleaseError('Unexpected Cloud Run service. Refusing to modify invocation policy.')
    return linked

def validate_callable(m):
    # Inspect Firebase metadata before acquiring any cloud credentials.
    if m['access']!='firebase-callable':
        return
    javascript = """
const entry = process.env.CHECK_ENTRY;
const mod = await import('./index.js');
const fn = mod.default?.[entry] ?? mod[entry];
if (typeof fn !== 'function' || !Object.hasOwn(fn.__endpoint ?? {}, 'callableTrigger') || typeof fn.run !== 'function') process.exit(3);
try {
  await fn.run({data:{}, auth:undefined, rawRequest:{headers:{}}});
} catch (error) {
  process.exit(error?.code === 'unauthenticated' ? 0 : 4);
}
process.exit(5);
"""
    import os
    e = {**os.environ,'CHECK_ENTRY':m['entryPoint'],
         'FUNCTIONS_EMULATOR':'true','GCLOUD_PROJECT':'demo-dateline',
         'GOOGLE_CLOUD_PROJECT':'demo-dateline'}
    subprocess.run(['node','--input-type=module','-e',javascript],env=e,cwd=ci.ROOT/'app/functions',check=True,timeout=20,stdout=subprocess.DEVNULL)

def run_iam(token, method, path, obj=None):
    data = json.dumps(obj).encode() if obj is not None else None
    return json.loads(ci.request(method,RUN_API+path,data,{'Authorization':'Bearer '+token,'Content-Type':'application/json'}))

def allow_invoker(token, path):
    policy=run_iam(token,'GET',path+':getIamPolicy?options.requestedPolicyVersion=3')
    bindings=policy.get('bindings',[])
    if bindings:
        raise ci.ReleaseError('Unexpected existing service bindings; refusing to change invocation policy.')
    if 'etag' not in policy:
        raise ci.ReleaseError('No IAM revision returned; refusing to set invocation policy.')
    out=run_iam(token,'POST',path+':setIamPolicy',{'policy':{
        'etag':policy['etag'],'version':3,'bindings':[{'role':'roles/run.invoker','members':['allUsers']}]}})
    if out.get('bindings')!=[{'role':'roles/run.invoker','members':['allUsers']}]:
        raise ci.ReleaseError('Cloud Run invoker policy was not verified.')

def revoke_new_invoker(token,path):
    policy=run_iam(token,'GET',path+':getIamPolicy?options.requestedPolicyVersion=3')
    if policy.get('bindings')!=[{'role':'roles/run.invoker','members':['allUsers']}] or not policy.get('etag'):
        raise ci.ReleaseError('Policy changed unexpectedly; inspect this new callable immediately.')
    result=run_iam(token,'POST',path+':setIamPolicy',{'policy':{'etag':policy['etag'],'version':3,'bindings':[]}})
    if result.get('bindings'):
        raise ci.ReleaseError('Rollback not verified; inspect this new callable immediately.')

def verify_http(m):
    url=f'https://{ci.REGION}-{ci.PROJECT}.cloudfunctions.net/{m["name"]}'
    req=urllib.request.Request(url, data=b'{"data":{}}', headers={'Content-Type':'application/json'})
    for _ in range(10):
        try:
            with ci.OPENER.open(req,timeout=10):
                raise ci.ReleaseError('Unexpected unauthenticated success. Inspect and restrict this endpoint.')
        except urllib.error.HTTPError as exc:
            if m['access']=='internal' and exc.code in (401,403,404):
                return
            if m['access']=='firebase-callable' and exc.code==401:
                try:
                    if json.load(exc).get('error',{}).get('status')=='UNAUTHENTICATED':
                        return
                except ValueError:
                    pass
            if exc.code not in (401,403,404,429,503):
                raise ci.ReleaseError(f'Unexpected anonymous HTTP status {exc.code}.') from None
        time.sleep(4)
    raise ci.ReleaseError('Endpoint access check did not reach its expected state.')

def run(args):
    if len(args)!=2 or args[0] not in ('validate','create'):
        raise ci.ReleaseError('Pass validate or create and the release manifest.')
    m=manifest(pathlib.Path(args[1]))
    if args[0]=='validate' or m['mode']=='verify':
        if m['mode']=='create':
            validate_callable(m)
        print(m['mode'])
        return
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    if not token:
        raise ci.ReleaseError('Missing deployment credentials.')
    path=ci.FUNCTIONS+'/'+m['name']
    try:
        ci.api(token,'GET',path)
    except ci.ReleaseError as exc:
        if str(exc)!='GET cloudfunctions.googleapis.com returned HTTP 404':
            raise
    else:
        raise ci.ReleaseError('Function already exists; no overwrite or IAM changes attempted.')
    source=ci.put_source(token,ci.zip_source())
    op=ci.api(token,'POST',ci.FUNCTIONS+'?'+urllib.parse.urlencode({'functionId':m['name']}),body(m,source))
    operation=op.get('name','')
    if not any(re.fullmatch(rf'projects/{re.escape(p)}/locations/{ci.REGION}/operations/[A-Za-z0-9_-]+',operation) for p in PROJECTS):
        raise ci.ReleaseError('Unexpected create operation name.')
    for _ in range(120):
        result=ci.api(token,'GET',operation)
        if result.get('done'):
            if result.get('error'):
                raise ci.ReleaseError(f'Creation failed; Google Cloud operation: {operation}.')
            linked=assert_created(ci.api(token,'GET',path),m)
            if m['access']=='firebase-callable':
                allow_invoker(token,linked)
                try:
                    verify_http(m)
                except (ci.ReleaseError,OSError,ValueError):
                    revoke_new_invoker(token,linked)
                    raise
            else:
                verify_http(m)
            print(f'{m["name"]}: new function active, settings and anonymous request behavior verified.')
            return
        time.sleep(5)
    raise ci.ReleaseError(f'Creation did not finish within the wait window: {operation}.')

if __name__=='__main__':
    try:
        run(sys.argv[1:])
    except (ci.ReleaseError,ValueError,OSError,subprocess.CalledProcessError) as exc:
        print(f'Dateline new function release stopped: {exc}',file=sys.stderr)
        sys.exit(1)

#!/usr/bin/env python3
"""Check or bind the existing source-only GitHub deployer to datelineApi alone."""
import importlib.util
import pathlib
import subprocess
import sys

spec=importlib.util.spec_from_file_location('release',pathlib.Path(__file__).with_name('dateline-functions-ci.py'))
ci=importlib.util.module_from_spec(spec)
spec.loader.exec_module(ci)
FN='datelineApi'
RESOURCE=ci.FUNCTIONS+'/'+FN

def gateway_function(token):
    f=ci.api(token,'GET',RESOURCE)
    if (ci.assert_app(f)!=FN or f.get('state')!='ACTIVE' or f.get('eventTrigger') or
        f.get('buildConfig',{}).get('entryPoint')!=FN or
        f.get('serviceConfig',{}).get('secretEnvironmentVariables') or
        f.get('serviceConfig',{}).get('secretVolumes')):
        raise ci.ReleaseError('Existing gateway does not match the expected configuration.')
    return f

def grant(token):
    gateway_function(token)
    policy=ci.api(token,'GET',RESOURCE+':getIamPolicy?options.requestedPolicyVersion=3')
    member='serviceAccount:'+ci.DEPLOYER
    bindings=policy.setdefault('bindings',[])
    matching=next((b for b in bindings if b['role']==ci.UPDATE_ROLE and not b.get('condition')),None)
    if matching and member in matching['members']:
        print('Source-only GitHub access on datelineApi already present.')
        return
    if not policy.get('etag'):
        raise ci.ReleaseError('Cannot safely update an IAM policy with no revision.')
    if matching:
        matching['members'].append(member)
    else:
        bindings.append({'role':ci.UPDATE_ROLE,'members':[member]})
    out=ci.api(token,'POST',RESOURCE+':setIamPolicy',{'policy':policy})
    if not any(b['role']==ci.UPDATE_ROLE and member in b['members'] and not b.get('condition') for b in out.get('bindings',[])):
        raise ci.ReleaseError('Could not verify the narrow IAM grant.')
    print('Verified source-only GitHub access on datelineApi.')

def main():
    if sys.argv[1:] not in (['absent'],['existing'],['grant']):
        raise ci.ReleaseError('Expected absent, existing, or grant.')
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    if not token:
        raise ci.ReleaseError('No Google Cloud session.')
    if sys.argv[1]=='absent':
        try:
            ci.api(token,'GET',RESOURCE)
        except ci.ReleaseError as exc:
            if str(exc)=='GET cloudfunctions.googleapis.com returned HTTP 404':
                return
            raise
        raise ci.ReleaseError('Gateway already exists; refusing to replace it.')
    if sys.argv[1]=='existing':
        gateway_function(token)
    else:
        grant(token)

if __name__=='__main__':
    try:
        main()
    except (ci.ReleaseError,ValueError,OSError,subprocess.CalledProcessError) as exc:
        print(f'Dateline gateway setup stopped: {exc}',file=sys.stderr)
        sys.exit(1)

import copy
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('create',pathlib.Path(__file__).with_name('dateline-new-functions.py'))
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class TestProvisioner(unittest.TestCase):
    m={'mode':'create','name':'dateline-api-smoke','entryPoint':'provisioningSmoke','access':'internal','settings':{'DATELINE_FEATURE_SMOKE':'enabled'}}

    def test_manifest_fail_closed(self):
        with tempfile.TemporaryDirectory() as d:
            path=pathlib.Path(d)/'release.json'
            for data in ({'mode':'verify'},self.m):
                path.write_text(json.dumps(data))
                self.assertEqual(mod.manifest(path),data)
            for data in ({**self.m,'name':'datelineHealth'},{**self.m,'access':'public'},
                         {**self.m,'settings':{'DATELINE_FEATURE_API_KEY':'value'}},
                         {**self.m,'settings':{'DATELINE_FEATURE_X':'line\nbreak'}},
                         {**self.m,'runtime':'another'}, {'mode':'delete'}):
                path.write_text(json.dumps(data))
                with self.assertRaises(mod.ci.ReleaseError):
                    mod.manifest(path)

    def test_create_asserts_identity_and_linked_service(self):
        f=mod.body(self.m,{'bucket':'test','object':'test.zip'})
        f['state']='ACTIVE'
        f['serviceConfig']['service']='projects/dateline-bb0ff/locations/asia-southeast1/services/dateline-api-smoke'
        self.assertEqual(mod.assert_created(f,self.m),f['serviceConfig']['service'])
        self.assertEqual(f['serviceConfig']['ingressSettings'],'ALLOW_INTERNAL_ONLY')
        for k,v in (('serviceAccountEmail','wrong'),('service','projects/dateline-bb0ff/locations/asia-southeast1/services/datelinehealth'),('secretEnvironmentVariables',[{}])):
            bad=copy.deepcopy(f)
            bad['serviceConfig'][k]=v
            with self.assertRaises(mod.ci.ReleaseError):
                mod.assert_created(bad,self.m)

    def test_verify_mode_does_not_authenticate(self):
        with tempfile.TemporaryDirectory() as d:
            path=pathlib.Path(d)/'release.json'
            path.write_text('{"mode":"verify"}')
            with patch.object(mod.subprocess,'check_output') as auth:
                mod.run(['create',str(path)])
            auth.assert_not_called()

    def test_existing_function_is_not_overwritten(self):
        with tempfile.TemporaryDirectory() as d:
            path=pathlib.Path(d)/'release.json'
            path.write_text(json.dumps(self.m))
            with patch.object(mod.subprocess,'check_output',return_value='dummy'), patch.object(mod.ci,'api',return_value={}) as api, patch.object(mod.ci,'put_source') as source:
                with self.assertRaises(mod.ci.ReleaseError):
                    mod.run(['create',str(path)])
                self.assertEqual(api.call_count,1)
                source.assert_not_called()

    def test_existing_run_invocation_bindings_are_never_overwritten(self):
        with patch.object(mod,'run_iam',return_value={'etag':'e','bindings':[{'role':'x','members':['y']}]}) as iam:
            with self.assertRaises(mod.ci.ReleaseError):
                mod.allow_invoker('dummy','service-path')
            self.assertEqual(iam.call_count,1)

if __name__=='__main__':
    unittest.main()

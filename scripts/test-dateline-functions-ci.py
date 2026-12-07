import importlib.util
import io
import json
import pathlib
import tempfile
import unittest
import zipfile
from unittest.mock import patch

path = pathlib.Path(__file__).with_name('dateline-functions-ci.py')
spec = importlib.util.spec_from_file_location('deploy', path)
ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ci)

def fixture():
    return {'name':ci.FUNCTIONS+'/getMyOnboarding','state':'ACTIVE','environment':'GEN_2',
        'labels':{'firebase-functions-codebase':'dateline-app'},
        'buildConfig':{'runtime':'nodejs22','entryPoint':'getMyOnboarding'},
        'serviceConfig':{'serviceAccountEmail':ci.RUNTIME,'environmentVariables':{'MODE':'sandbox'},
          'secretEnvironmentVariables':[{'key':'EXISTING_SECRET','version':'1'}]}}

class Checks(unittest.TestCase):
    def test_refuses_foreign_project_health_or_runtime(self):
        for patch_fields in [{'name':ci.FUNCTIONS+'/datelineHealth'},
                             {'name':'projects/other/locations/asia-southeast1/functions/getMyOnboarding'},
                             {'labels':{}}, {'serviceConfig':{'serviceAccountEmail':'other'}}]:
            with self.assertRaises(ci.ReleaseError):
                ci.assert_app({**fixture(),**patch_fields})

    def test_release_manifest_rejects_duplicates_and_path_injection(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder)/'request.json'
            for names in [['getMyOnboarding','getMyOnboarding'],['../private'],['datelineHealth'],[]]:
                path.write_text(json.dumps({'mode':'release','functions':names,'request':'Test'}))
                with self.assertRaises(ci.ReleaseError):
                    ci.manifest(path)

    def test_permission_probe_does_not_release(self):
        with patch.object(ci, 'api',side_effect=[fixture(),{'permissions':[]}]) as api:
            with self.assertRaises(ci.ReleaseError):
                ci.preflight('fake',['getMyOnboarding'])
        self.assertEqual([c.args[1] for c in api.call_args_list],['GET','POST'])
        self.assertTrue(api.call_args.args[2].endswith(':testIamPermissions'))

    def test_release_only_patches_source_and_builder(self):
        f=fixture()
        op={'name':ci.PARENT+'/operations/local'}
        with patch.object(ci,'api',side_effect=[op,{'done':True},f]) as api:
            ci.release_one('fake',f,{'bucket':'staging','object':'source.zip'})
        _,method,url,payload=api.call_args_list[0].args
        self.assertEqual(method,'PATCH')
        self.assertIn('buildConfig.source.storageSource',url)
        self.assertEqual(set(payload),{'name','buildConfig'})
        self.assertEqual(set(payload['buildConfig']),{'source','serviceAccount'})

    def test_archive_contains_tracked_app_code_only(self):
        with zipfile.ZipFile(io.BytesIO(ci.zip_source())) as archive:
            names=archive.namelist()
        self.assertIn('index.js',names)
        self.assertIn('package-lock.json',names)
        self.assertFalse(any(n.startswith('test/') or any(p.startswith('.') or p=='node_modules' for p in n.split('/')) for n in names))

if __name__=='__main__':
    unittest.main()

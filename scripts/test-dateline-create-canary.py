#!/usr/bin/env python3
import contextlib
import importlib.util
import io
import json
import pathlib
import tempfile
import unittest
import urllib.error
import zipfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('canary', pathlib.Path(__file__).with_name('dateline-create-canary.py'))
canary = importlib.util.module_from_spec(spec)
spec.loader.exec_module(canary)

class TestCanary(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.manifest = pathlib.Path(directory.name) / 'mode.json'
        self.payload = canary.body({'bucket': 'staging', 'object': 'payload'})
        self.payload['state'] = 'ACTIVE'

    def run_mode(self, mode):
        self.manifest.write_text(json.dumps({'mode': mode}))
        with patch.object(canary.subprocess, 'check_output', return_value='test-access-token'), contextlib.redirect_stdout(io.StringIO()):
            canary.run([str(self.manifest)])

    def test_package_is_self_contained(self):
        with zipfile.ZipFile(io.BytesIO(canary.package())) as archive:
            self.assertEqual(set(archive.namelist()), {'index.js', 'package.json'})
            self.assertNotIn(b'firebase', archive.read('index.js'))

    def test_exact_create_and_configuration(self):
        not_found = canary.ci.ReleaseError('GET cloudfunctions.googleapis.com returned HTTP 404')
        op = 'projects/dateline-bb0ff/locations/asia-southeast1/operations/test'
        with patch.object(canary.ci, 'api', side_effect=[not_found, {'name': op}, {'done': True}, self.payload]) as api, \
             patch.object(canary.ci, 'put_source', return_value={'bucket': 'staging', 'object': 'payload'}), \
             patch.object(canary.ci.OPENER, 'open', side_effect=urllib.error.HTTPError('https://example.com', 403, '', {}, None)):
            self.run_mode('create')
        _, verb, path, body = api.call_args_list[1].args
        self.assertEqual(verb, 'POST')
        self.assertTrue(path.endswith('?functionId=dateline-ci-create-canary-v2'))
        self.assertEqual(body['serviceConfig']['ingressSettings'], 'ALLOW_INTERNAL_ONLY')
        self.assertEqual(body['serviceConfig']['environmentVariables'], {'DATELINE_CANARY': 'keyless-create'})
        self.assertNotIn('secretEnvironmentVariables', body['serviceConfig'])
        self.assertNotEqual(body['serviceConfig']['serviceAccountEmail'], canary.ci.RUNTIME)

    def test_verify_missing_never_uploads_or_creates(self):
        with patch.object(canary.ci, 'api', side_effect=canary.ci.ReleaseError('GET cloudfunctions.googleapis.com returned HTTP 404')) as api, \
             patch.object(canary.ci, 'put_source') as upload:
            self.run_mode('verify')
            self.assertEqual(api.call_count, 1)
            upload.assert_not_called()

    def test_existing_wrong_identity_or_ingress_never_overwritten(self):
        for key, setting in (('serviceAccountEmail', canary.ci.RUNTIME), ('ingressSettings', 'ALLOW_ALL')):
            self.payload['serviceConfig'][key] = setting
            with patch.object(canary.ci, 'api', return_value=self.payload) as api, patch.object(canary.ci, 'put_source') as upload:
                with self.assertRaises(canary.ci.ReleaseError):
                    self.run_mode('create')
                self.assertEqual(api.call_count, 1)
                upload.assert_not_called()
            self.payload['serviceConfig'][key] = canary.body({})['serviceConfig'][key]

    def test_manifest_cannot_select_a_target(self):
        self.manifest.write_text('{"mode":"create","name":"datelineHealth"}')
        with self.assertRaises(canary.ci.ReleaseError):
            canary.mode(self.manifest)

if __name__ == '__main__':
    unittest.main()

#!/usr/bin/env python3
import importlib.util
import pathlib
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('gateway',pathlib.Path(__file__).with_name('dateline-gateway-iam.py'))
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class TestGatewayPolicy(unittest.TestCase):
    def test_grant_preserves_policy_and_touches_only_gateway(self):
        unrelated={'role':'existing','members':['serviceAccount:example']}
        previous={'etag':'fixed','bindings':[unrelated]}
        member='serviceAccount:'+mod.ci.DEPLOYER
        wanted={'role':mod.ci.UPDATE_ROLE,'members':[member]}
        with patch.object(mod,'gateway_function'),patch.object(mod.ci,'api',side_effect=[previous,{'bindings':[unrelated,wanted]}]) as api:
            mod.grant('example')
        self.assertEqual(api.call_args_list[0].args[2],mod.RESOURCE+':getIamPolicy?options.requestedPolicyVersion=3')
        self.assertEqual(api.call_args_list[1].args,('example','POST',mod.RESOURCE+':setIamPolicy',{'policy':{'etag':'fixed','bindings':[unrelated,wanted]}}))

    def test_grant_is_idempotent_and_refuses_missing_etag(self):
        member='serviceAccount:'+mod.ci.DEPLOYER
        present={'role':mod.ci.UPDATE_ROLE,'members':[member]}
        with patch.object(mod,'gateway_function'),patch.object(mod.ci,'api',return_value={'bindings':[present]}) as api:
            mod.grant('example')
            self.assertEqual(api.call_count,1)
        with patch.object(mod,'gateway_function'),patch.object(mod.ci,'api',return_value={'bindings':[]}) as api:
            with self.assertRaises(mod.ci.ReleaseError):
                mod.grant('example')
            self.assertEqual(api.call_count,1)

if __name__=='__main__':
    unittest.main()

import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'BIO engine/scripts/dune-comments.py'
HELPER = ROOT / 'BIO engine/scripts/dune-syntax.cjs'
AGENTS = ['cursor', 'claude', 'codex', 'copilot', 'gemini', 'windsurf']
SPEC = importlib.util.spec_from_file_location('dune_check', SCRIPT)
CHECKER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECKER)


class DuneCommentsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        parent = ROOT / '開發資料/logs'
        parent.mkdir(parents=True, exist_ok=True)
        cls.temporary = tempfile.TemporaryDirectory(prefix='dune-hook-fixture-', dir=parent)
        cls.addClassCleanup(cls.temporary.cleanup)
        cls.root = Path(cls.temporary.name)
        scripts = cls.root / 'BIO engine/scripts'
        scripts.mkdir(parents=True)
        shutil.copyfile(SCRIPT, scripts / SCRIPT.name)
        shutil.copyfile(HELPER, scripts / HELPER.name)
        cls.script = scripts / SCRIPT.name
        cls.git('init', '-q')
        cls.git('config', 'core.autocrlf', 'false')
        cls.git('config', 'core.hooksPath', str(cls.root / 'empty-hooks'))
        (cls.root / 'legacy.py').write_text('# retained legacy comment\nvalue = 1\n', encoding='utf-8')
        cls.git('add', '.')
        cls.git('-c', 'user.name=Dune Test', '-c', 'user.email=dune@example.invalid',
                '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture')

    @classmethod
    def git(cls, *args):
        return subprocess.run(['git', '-C', str(cls.root), *args], capture_output=True, check=True)

    def tearDown(self):
        for name in ['candidate.py', 'candidate.js', 'candidate.tsx']:
            file = self.root / name
            if file.exists():
                file.unlink()
        self.git('reset', '-q')

    def run_check(self, *args, payload=None):
        return subprocess.run([sys.executable, str(self.script), *args], cwd=self.root,
                              input=json.dumps(payload) if payload is not None else '',
                              capture_output=True, text=True, encoding='utf-8')

    def syntax(self, file, text):
        result = subprocess.run(['node', str(HELPER)], input=json.dumps({
            'root': str(ROOT), 'file': file, 'text': text}), capture_output=True, text=True, encoding='utf-8')
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def assert_blocked(self, result, agent):
        if agent == 'windsurf':
            self.assertEqual(result.returncode, 2, result.stdout + result.stderr)
            self.assertEqual(result.stdout, '')
            self.assertIn(CHECKER.MESSAGE, result.stderr)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
            response = json.loads(result.stdout)
            if agent == 'cursor':
                self.assertIn(CHECKER.MESSAGE, response['followup_message'])
            else:
                self.assertEqual(response['decision'], 'deny' if agent == 'gemini' else 'block')
                self.assertIn(CHECKER.MESSAGE, response['reason'])
            self.assertNotIn('continue', response)

    def test_babel_loads_and_preserves_url_and_color_literals(self):
        text = 'const url = "https://example.test/#part"; const color = "#aabbcc";\n'
        result = self.syntax('candidate.js', text)
        self.assertEqual(result['parser']['name'], '@babel/parser')
        self.assertTrue(Path(result['parser']['path']).is_file())
        self.assertEqual(result['ranges'], [])

    def test_babel_comments_strings_and_jsx_ranges(self):
        fixtures = [('candidate.js', 'const value = 1; // blocked\n'),
                    ('candidate.js', '"explanation";\nconst value = 1;\n'),
                    ('candidate.tsx', 'const view = <div>{/* blocked */}</div>;\n')]
        for file, text in fixtures:
            with self.subTest(file=file, text=text):
                result = self.syntax(file, text)
                self.assertTrue(result['ranges'])
                encoded = text.encode('utf-8')
                self.assertTrue(any(b'blocked' in encoded[value['start']:value['end']] or
                                    b'explanation' in encoded[value['start']:value['end']]
                                    for value in result['ranges']))
        self.assertEqual(self.syntax('candidate.ts', '/// <reference types="node" />\nconst x = 1;')['ranges'], [])
        self.assertEqual(self.syntax('candidate.js', '"use strict";\nconst x = 1;')['ranges'], [])

    def test_licenses_directives_and_semantic_hash(self):
        text = '/*! Copyright 2026 Example; SPDX-License-Identifier: MIT */\n"use strict";\nconst x = 1; // explanation\n'
        result = subprocess.run(['node', str(HELPER)], input=json.dumps({
            'root': str(ROOT), 'file': 'candidate.js', 'text': text, 'semantic': True}),
            capture_output=True, text=True, encoding='utf-8', check=True)
        before = json.loads(result.stdout)
        self.assertEqual(before['preserved'][0]['reason'], 'license')
        self.assertEqual(len(before['ranges']), 1)
        cleaned = text.replace('// explanation', '')
        result = subprocess.run(['node', str(HELPER)], input=json.dumps({
            'root': str(ROOT), 'file': 'candidate.js', 'text': cleaned, 'semantic': True}),
            capture_output=True, text=True, encoding='utf-8', check=True)
        self.assertEqual(before['semanticHash'], json.loads(result.stdout)['semanticHash'])

    def test_inventory_is_read_only_and_existing_comments_do_not_block_diff(self):
        before = (self.root / 'legacy.py').read_bytes()
        report = self.run_check('--inventory')
        self.assertEqual(report.returncode, 0, report.stderr)
        self.assertIn('legacy.py:1:', report.stdout)
        self.assertEqual((self.root / 'legacy.py').read_bytes(), before)
        self.assertEqual(self.run_check().returncode, 0)

    def test_dependency_sources_are_excluded(self):
        dependency = self.root / 'node_modules/example/index.js'
        dependency.parent.mkdir(parents=True, exist_ok=True)
        dependency.write_text('invalid dependency content {', encoding='utf-8')
        self.assertEqual(self.run_check('--inventory').returncode, 0)

    def test_reference_tree_is_excluded_for_all_languages_and_hook_modes(self):
        for extension in ['js', 'ts', 'py', 'java', 'ps1']:
            reference = self.root / ('參考資料/nested/vendor.' + extension)
            reference.parent.mkdir(parents=True, exist_ok=True)
            reference.write_text('invalid external source {', encoding='utf-8')
        report = self.run_check('--inventory')
        self.assertEqual(report.returncode, 0, report.stderr)
        self.assertNotIn('參考資料', report.stdout + report.stderr)
        self.assertEqual(self.run_check().returncode, 0)
        self.git('add', '參考資料')
        self.assertEqual(self.run_check('--staged').returncode, 0)
        for agent in AGENTS:
            result = self.run_check('--agent', agent, payload={'tool_info': {
                'file_path': '參考資料/nested/vendor.js', 'content': 'invalid external source {'}})
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_local_development_tree_is_excluded_without_gitignore(self):
        for relative in ['開發資料/tests/sample.test.cjs', '開發資料/tests/dune-init/test_sample.py',
                         '開發資料/backups/nested/tool.js', '開發資料/fixtures/Fixture.java']:
            location = self.root / relative
            location.parent.mkdir(parents=True, exist_ok=True)
            location.write_text('const value = 1; // local development comment\n' if relative.endswith('.js') or
                                relative.endswith('.cjs') else 'value = 1  # local development comment\n',
                                encoding='utf-8')
        self.assertFalse((self.root / '.gitignore').exists())
        report = self.run_check('--inventory')
        self.assertEqual(report.returncode, 0, report.stderr)
        self.assertNotIn('開發資料', report.stdout + report.stderr)
        self.assertEqual(self.run_check().returncode, 0)
        self.git('add', '開發資料')
        self.assertEqual(self.run_check('--staged').returncode, 0)
        for agent in AGENTS:
            with self.subTest(agent=agent):
                result = self.run_check('--agent', agent, payload={'tool_info': {
                    'file_path': '開發資料/tests/sample.test.cjs', 'content': 'const value = 1; // blocked\n'}})
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout, '' if agent == 'windsurf' else '{}\n')
        self.assertTrue(CHECKER.in_scope('開發資料x/tool.js'))
        self.assertTrue(CHECKER.in_scope('BIO engine/scripts/lib/bio-review.cjs'))
        self.assertTrue(CHECKER.in_scope('tests/minecraft-vanilla-pipeline/sample.test.cjs'))

    def test_formal_tests_follow_business_code_rules(self):
        candidate = self.root / 'tests/sample.test.cjs'
        candidate.parent.mkdir(parents=True, exist_ok=True)
        try:
            candidate.write_text('const value = 1; // blocked\n', encoding='utf-8')
            result = self.run_check()
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertIn('tests/sample.test.cjs:1:', result.stdout)
            for agent in AGENTS:
                with self.subTest(agent=agent):
                    if agent == 'windsurf':
                        result = self.run_check('--agent', agent, payload={'tool_info': {
                            'file_path': 'tests/new.test.cjs', 'content': 'const value = 1; // blocked\n'}})
                    else:
                        result = self.run_check('--agent', agent)
                    self.assert_blocked(result, agent)
            self.git('add', 'tests/sample.test.cjs')
            result = self.run_check('--staged')
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertIn('tests/sample.test.cjs:1:', result.stdout)
        finally:
            self.git('reset', '-q')
            candidate.unlink()

    def test_untracked_js_comment_blocks_and_staged_uses_index(self):
        candidate = self.root / 'candidate.js'
        candidate.write_text('const value = 1; // blocked\n', encoding='utf-8')
        result = self.run_check()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('candidate.js:1:', result.stdout)
        self.git('add', 'candidate.js')
        candidate.write_text('const value = 1;\n', encoding='utf-8')
        result = self.run_check('--staged')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('candidate.js:1:', result.stdout)

    def test_six_agent_block_contracts(self):
        candidate = self.root / 'candidate.py'
        candidate.write_text('value = 1\n', encoding='utf-8')
        for agent in AGENTS:
            with self.subTest(agent=agent):
                if agent == 'windsurf':
                    result = self.run_check('--agent', agent, payload={'tool_info': {
                        'file_path': 'candidate.py', 'edits': [
                            {'old_string': 'value = 1', 'new_string': 'value = 1 # blocked'}]}})
                    self.assertEqual(candidate.read_text(encoding='utf-8'), 'value = 1\n')
                else:
                    candidate.write_text('value = 1 # blocked\n', encoding='utf-8')
                    result = self.run_check('--agent', agent)
                self.assert_blocked(result, agent)
                candidate.write_text('value = 1\n', encoding='utf-8')

    def test_six_agent_allow_contracts(self):
        for agent in AGENTS:
            with self.subTest(agent=agent):
                result = self.run_check('--agent', agent, payload={'tool_info': {
                    'file_path': 'candidate.py', 'content': 'value = "#color https://example.test"\n'}})
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout, '' if agent == 'windsurf' else '{}\n')

    def test_parser_errors_block_agents(self):
        candidate = self.root / 'candidate.py'
        candidate.write_text('value = (', encoding='utf-8')
        for agent in AGENTS:
            with self.subTest(agent=agent):
                payload = {'tool_info': {'file_path': 'candidate.py', 'content': 'value = ('}}
                self.assert_blocked(self.run_check('--agent', agent, payload=payload), agent)

    def test_missing_js_parser_blocks_checks_and_agents(self):
        candidate = self.root / 'candidate.js'
        candidate.write_text('const value = 1;\n', encoding='utf-8')
        helper = self.root / 'BIO engine/scripts/dune-syntax.cjs'
        before = helper.read_bytes()
        try:
            helper.write_text('process.stdout.write(JSON.stringify({unsupported:"missing parser"}));', encoding='utf-8')
            self.assertEqual(self.run_check().returncode, 1)
            for agent in AGENTS:
                payload = {'tool_info': {'file_path': 'candidate.js', 'content': 'const value = 1;'}}
                self.assert_blocked(self.run_check('--agent', agent, payload=payload), agent)
        finally:
            helper.write_bytes(before)

    def test_windsurf_checks_pending_js_write_and_rejects_unknown_payload(self):
        result = self.run_check('--agent', 'windsurf', payload={'tool_info': {
            'file_path': 'candidate.js', 'content': 'const value = 1; // blocked\n'}})
        self.assert_blocked(result, 'windsurf')
        self.assertFalse((self.root / 'candidate.js').exists())
        self.assert_blocked(self.run_check('--agent', 'windsurf', payload={}), 'windsurf')


if __name__ == '__main__':
    unittest.main()

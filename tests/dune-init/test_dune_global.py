import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('dune_global', ROOT / 'BIO engine/scripts/dune_global.py')
CORE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CORE)


class GlobalHooks(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name).resolve()
        self.home = self.directory / 'home'
        self.repo = self.directory / 'repo with spaces'
        self.repo.mkdir()
        subprocess.run(['git', 'init', str(self.repo)], check=True, capture_output=True)
        (self.repo / 'checker.py').write_text('import json\nprint(json.dumps({"decision":"block","reason":"violation"}))\n', encoding='utf-8')
        CORE.save(self.repo / '.dune-hook.json', {'schemaVersion': 1, 'checker': 'checker.py'})
        self.home.mkdir()
        self.trust(self.repo)

    def trust(self, root):
        with (self.home / 'config.toml').open('a', encoding='utf-8') as stream:
            stream.write('\n[projects.' + json.dumps(str(root)) + ']\ntrust_level="trusted"\n')

    def payload(self, event='Stop', **extra):
        return {'hook_event_name': event, 'cwd': str(self.repo), **extra}

    def test_events_block_and_repeated_failure_stops_loop(self):
        for event in CORE.EVENTS:
            self.assertEqual(CORE.dispatch(self.payload(event), self.home)['decision'], 'block')
            self.assertFalse(CORE.dispatch(self.payload(event, stop_hook_active=True), self.home)['continue'])
        self.assertEqual(CORE.dispatch(self.payload('Interrupt'), self.home), {})

    def test_success_and_nested_cwd_use_project_guidance(self):
        (self.repo / 'AGENTS.md').write_text('project acceptance rules', encoding='utf-8')
        CORE.save(self.repo / '.dune-hook.json', {'schemaVersion': 1, 'checker': 'checker.py', 'guidance': ['AGENTS.md']})
        nested = self.repo / 'nested'
        nested.mkdir()
        result = CORE.dispatch({**self.payload(), 'cwd': str(nested)}, self.home)
        self.assertIn(str(self.repo / 'AGENTS.md'), result['reason'])
        (self.repo / 'checker.py').write_text('print("{}")\n', encoding='utf-8')
        self.assertEqual(CORE.dispatch(self.payload(), self.home), {})

    def test_project_migration_preserves_unrelated_handlers_and_rolls_back(self):
        legacy = {'type': 'command', 'command': "python -c \"'git','rev-parse','--show-toplevel'; 'dune-comments.py'; '--agent','codex'\""}
        original = {'hooks': {'Stop': [{'hooks': [legacy, {'command': 'other'}]}]}}
        CORE.save(self.repo / '.codex/hooks.json', original)
        result = CORE.install(self.home, 'install', [str(self.repo)])
        self.assertEqual(CORE.read_json(self.repo / '.codex/hooks.json')['hooks']['Stop'][0]['hooks'], [{'command': 'other'}])
        CORE.restore(Path(result['backup']))
        self.assertEqual(CORE.read_json(self.repo / '.codex/hooks.json'), original)

    def test_migration_without_adapter_leaves_existing_hook_unchanged(self):
        (self.repo / '.dune-hook.json').unlink()
        original = {'hooks': {'Stop': [{'hooks': [{'command': 'other'}]}]}}
        CORE.save(self.repo / '.codex/hooks.json', original)
        with self.assertRaises(ValueError):
            CORE.install(self.home, 'install', [str(self.repo)])
        self.assertEqual(CORE.read_json(self.repo / '.codex/hooks.json'), original)

    def test_unconfigured_and_untrusted_projects_do_not_execute(self):
        (self.home / 'config.toml').unlink()
        with patch.object(CORE.subprocess, 'run', wraps=subprocess.run) as run:
            self.assertIn('trust', CORE.dispatch(self.payload(), self.home)['systemMessage'])
            self.assertEqual(run.call_count, 1)
        (self.repo / '.dune-hook.json').unlink()
        self.assertEqual(CORE.dispatch(self.payload(), self.home), {})

    def test_local_legacy_hook_takes_ownership(self):
        handler = {'command': "python -c \"'git','rev-parse','--show-toplevel'; 'dune-comments.py'; '--agent','codex'\""}
        CORE.save(self.repo / '.codex/hooks.json', {'hooks': {'Stop': [{'hooks': [handler]}]}})
        self.assertEqual(CORE.dispatch(self.payload(), self.home), {})
        self.assertEqual(CORE.dispatch(self.payload('SubagentStop'), self.home)['decision'], 'block')

    def test_invalid_project_adapter_is_rejected(self):
        for adapter in [{'schemaVersion': 2}, {'schemaVersion': 1, 'checker': '../escape.py'},
                        {'schemaVersion': 1, 'checker': 'checker.py', 'timeout': 0}]:
            CORE.save(self.repo / '.dune-hook.json', adapter)
            with self.assertRaises((ValueError, KeyError)):
                CORE.dispatch(self.payload(), self.home)

    def test_checker_failure_and_timeout_are_not_success(self):
        (self.repo / 'checker.py').write_text('print("not-json")\n', encoding='utf-8')
        with self.assertRaises(ValueError):
            CORE.dispatch(self.payload(), self.home)
        with patch.object(CORE, 'project_root', return_value=self.repo), patch.object(CORE.subprocess, 'run', side_effect=subprocess.TimeoutExpired('checker', 1)):
            with self.assertRaises(subprocess.TimeoutExpired):
                CORE.dispatch(self.payload(), self.home)

    def test_install_update_remove_restore_preserves_other_hooks_and_trust(self):
        original = {'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'echo other'}]}]}}
        CORE.save(self.home / 'hooks.json', original)
        trust_bytes = (self.home / 'config.toml').read_bytes()
        first = CORE.install(self.home, 'install', [])
        CORE.install(self.home, 'install', [])
        config = CORE.read_json(self.home / 'hooks.json')
        self.assertEqual(sum(CORE.managed(h) for entry in config['hooks']['Stop'] for h in entry['hooks']), 1)
        self.assertIn('echo other', json.dumps(config))
        CORE.install(self.home, 'remove', [])
        self.assertFalse((self.home / 'dune/core.py').exists())
        self.assertEqual(CORE.read_json(self.home / 'hooks.json'), {**original, 'hooks': {**original['hooks'], 'SubagentStop': []}})
        CORE.restore(Path(first['backup']))
        self.assertEqual(CORE.read_json(self.home / 'hooks.json'), original)
        self.assertEqual((self.home / 'config.toml').read_bytes(), trust_bytes)

    def test_fresh_process_and_worktree_use_current_root(self):
        subprocess.run(['git', '-C', str(self.repo), '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'add', '.'], check=True, capture_output=True)
        subprocess.run(['git', '-C', str(self.repo), '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'fixture'], check=True, capture_output=True)
        worktree = self.directory / 'worktree'
        subprocess.run(['git', '-C', str(self.repo), 'worktree', 'add', '--detach', str(worktree)], check=True, capture_output=True)
        self.trust(worktree)
        CORE.install(self.home, 'install', [])
        core = self.home / 'dune/core.py'
        digest = CORE.hashlib.sha256(core.read_bytes()).hexdigest()
        for root in [self.repo, worktree]:
            payload = {**self.payload(), 'cwd': str(root)}
            result = subprocess.run([sys.executable, str(core), 'run', '--home', str(self.home), '--core-sha', digest], input=json.dumps(payload), text=True, encoding='utf-8', capture_output=True, check=True)
            self.assertEqual(json.loads(result.stdout)['decision'], 'block')
        result = subprocess.run([sys.executable, str(core), 'run', '--home', str(self.home), '--core-sha', 'wrong'], input=json.dumps(self.payload()), text=True, encoding='utf-8', capture_output=True, check=True)
        self.assertFalse(json.loads(result.stdout)['continue'])

    def test_install_preserves_native_legacy_disable_and_trust_state(self):
        path = self.home / 'config.toml'
        with path.open('a', encoding='utf-8') as stream:
            stream.write('\n[hooks.state."legacy-source:stop:0:0"]\nenabled=false\ntrusted_hash="sha256:reviewed"\n')
        original = path.read_bytes()
        for action in ['install', 'install', 'remove']:
            CORE.install(self.home, action, [])
            self.assertEqual(path.read_bytes(), original)
            state = CORE.tomllib.loads(path.read_text(encoding='utf-8'))['hooks']['state']['legacy-source:stop:0:0']
            self.assertFalse(state['enabled'])
            self.assertEqual(state['trusted_hash'], 'sha256:reviewed')


if __name__ == '__main__':
    unittest.main()

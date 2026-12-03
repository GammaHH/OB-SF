import json
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
CONFIGS = {'codex': ROOT / '.codex/hooks.json', 'claude': ROOT / '.claude/settings.json'}


class InstalledHooksTests(unittest.TestCase):
    def setUp(self):
        if not all(file.exists() for file in CONFIGS.values()):
            self.skipTest('等待安裝實際 Agent 鉤子')
        self.temporary = tempfile.TemporaryDirectory(prefix='dune-installed-fixture-', dir=ROOT / '開發資料/logs')
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        scripts = self.root / 'BIO engine/scripts'
        scripts.mkdir(parents=True)
        for name in ['dune-comments.py', 'dune-syntax.cjs']:
            shutil.copyfile(ROOT / 'BIO engine/scripts' / name, scripts / name)
        self.git('init', '-q')
        self.git('config', 'core.autocrlf', 'false')
        self.git('config', 'core.hooksPath', str(self.root / 'empty-hooks'))
        self.git('add', '.')
        self.commit('fixture', check=True)

    def git(self, *args, check=True):
        return subprocess.run(['git', '-C', str(self.root), *args],
                              capture_output=True, text=True, encoding='utf-8', check=check)

    def commit(self, message, check=False):
        return self.git('-c', 'user.name=Dune Test', '-c', 'user.email=dune@example.invalid',
                        '-c', 'commit.gpgsign=false', 'commit', '-qm', message, check=check)

    def test_installed_stop_and_subagent_handlers_block_and_allow(self):
        config = json.loads(CONFIGS['codex'].read_text(encoding='utf-8'))
        local = [handler for group in config['hooks']['Stop'] for handler in group['hooks']
                 if 'dune-comments.py' in handler.get('command', '')]
        configs = CONFIGS if local else self.global_configs()
        self.exercise_handlers(configs)

    def global_configs(self):
        spec = importlib.util.spec_from_file_location('dune_global_integration', ROOT / 'BIO engine/scripts/dune_global.py')
        core = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(core)
        temporary = tempfile.TemporaryDirectory(prefix='dune-global-integration-')
        self.addCleanup(temporary.cleanup)
        home = Path(temporary.name).resolve()
        core.save(self.root / '.dune-hook.json', {'schemaVersion': 1, 'checker': 'BIO engine/scripts/dune-comments.py'})
        (home / 'config.toml').write_text('[projects.' + json.dumps(str(self.root)) + ']\ntrust_level="trusted"\n', encoding='utf-8')
        core.install(home, 'install', [])
        self.global_home = home
        return {**CONFIGS, 'codex': home / 'hooks.json'}

    def test_global_handlers_run_the_real_project_checker(self):
        self.exercise_handlers(self.global_configs())

    def exercise_handlers(self, configs):
        candidate = self.root / 'candidate.js'
        subdirectory = self.root / 'subdirectory'
        subdirectory.mkdir()
        for agent, config in configs.items():
            for event in ['Stop', 'SubagentStop']:
                handlers = [handler for group in json.loads(config.read_text(encoding='utf-8'))['hooks'][event]
                            for handler in group['hooks'] if 'dune-comments.py' in handler['command'] or
                            any('dune-comments.py' in value for value in handler.get('args', [])) or
                            'dune/core.py' in handler['command'].replace('\\', '/')]
                self.assertEqual(len(handlers), 1)
                for blocked in [True, False]:
                    with self.subTest(agent=agent, event=event, blocked=blocked):
                        candidate.write_text('const x = 1;' + (' // blocked' if blocked else '') + '\n', encoding='utf-8')
                        handler = handlers[0]
                        environment = os.environ.copy()
                        if agent == 'claude':
                            self.assertEqual(handler['command'], 'python')
                            self.assertEqual(handler['onFailure'], 'block')
                            self.assertNotIn('shell', handler)
                            environment['CLAUDE_PROJECT_DIR'] = str(self.root)
                            executable = shutil.which(handler['command'])
                            self.assertTrue(executable)
                            arguments = [executable, *[value.replace('${CLAUDE_PROJECT_DIR}', str(self.root))
                                                       for value in handler['args']]]
                        else:
                            if hasattr(self, 'global_home'):
                                environment['CODEX_HOME'] = str(self.global_home)
                            powershell = shutil.which('pwsh') or shutil.which('powershell')
                            self.assertTrue(powershell)
                            arguments = [powershell, '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
                                         handler.get('commandWindows', handler['command'])]
                        result = subprocess.run(arguments, shell=False, cwd=subdirectory, env=environment,
                                                input=json.dumps({'hook_event_name': event, 'cwd': str(subdirectory)}),
                                                capture_output=True, text=True, encoding='utf-8')
                        self.assertEqual(result.returncode, 0, result.stderr)
                        output = json.loads(result.stdout)
                        self.assertEqual(output.get('decision'), 'block' if blocked else None)
                        self.assertNotIn('continue', output)
                        if blocked:
                            self.assertIn('candidate.js:1:', output['reason'])

    def test_real_git_precommit_rejects_and_allows_commits(self):
        hooks = Path(subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', '--git-path', 'hooks'], encoding='utf-8').strip())
        if not hooks.is_absolute():
            hooks = ROOT / hooks
        self.assertIn('dune-comments.py', (hooks / 'pre-commit').read_text(encoding='utf-8'))
        self.git('config', 'core.hooksPath', str(hooks))
        candidate = self.root / 'candidate.js'
        candidate.write_text('const x = 1; // blocked\n', encoding='utf-8')
        self.git('add', 'candidate.js')
        before = self.git('rev-parse', 'HEAD').stdout
        blocked = self.commit('must be rejected')
        self.assertNotEqual(blocked.returncode, 0)
        self.assertIn('candidate.js:1:', blocked.stdout + blocked.stderr)
        self.assertEqual(self.git('rev-parse', 'HEAD').stdout, before)
        candidate.write_text('const x = 1;\n', encoding='utf-8')
        self.git('add', 'candidate.js')
        allowed = self.commit('clean fixture commit')
        self.assertEqual(allowed.returncode, 0, allowed.stderr)
        reference = self.root / '參考資料/vendor.js'
        reference.parent.mkdir()
        reference.write_text('external source {', encoding='utf-8')
        self.git('add', '參考資料')
        allowed = self.commit('excluded reference fixture')
        self.assertEqual(allowed.returncode, 0, allowed.stderr)
        self.assertEqual(reference.read_text(encoding='utf-8'), 'external source {')

    def test_claude_exec_runs_with_shells_unavailable(self):
        handler = next(handler for group in json.loads(CONFIGS['claude'].read_text(encoding='utf-8'))['hooks']['Stop']
                       for handler in group['hooks'] if any('dune-comments.py' in value for value in handler.get('args', [])))
        environment = os.environ.copy()
        executables = [shutil.which(name) for name in ['python', 'node', 'git']]
        self.assertTrue(all(executables))
        git = Path(executables[2])
        git_cmd = git.parents[1] / 'cmd' / 'git.exe'
        if os.name == 'nt' and git.parent.name.lower() == 'bin' and git_cmd.is_file():
            executables[2] = str(git_cmd)
        environment['PATH'] = os.pathsep.join(dict.fromkeys(str(Path(value).parent) for value in executables))
        environment['ComSpec'] = str(self.root / 'unavailable-cmd.exe')
        environment['CLAUDE_PROJECT_DIR'] = str(self.root)
        for shell in ['bash', 'sh', 'pwsh', 'powershell', 'cmd']:
            self.assertIsNone(shutil.which(shell, path=environment['PATH']))
        arguments = [executables[0], *[value.replace('${CLAUDE_PROJECT_DIR}', str(self.root)) for value in handler['args']]]
        candidate = self.root / 'candidate.js'
        for blocked in [True, False]:
            candidate.write_text('const x = 1;' + (' // blocked' if blocked else '') + '\n', encoding='utf-8')
            result = subprocess.run(arguments, shell=False, cwd=self.root, env=environment,
                                    input='{}', capture_output=True, text=True, encoding='utf-8')
            self.assertEqual(result.returncode, 0, result.stderr)
            output = json.loads(result.stdout)
            self.assertEqual(output.get('decision'), 'block' if blocked else None)


if __name__ == '__main__':
    unittest.main()

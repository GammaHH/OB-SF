import argparse
import importlib.util
import json
from pathlib import Path
import sys


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('dune_check', ROOT / 'BIO engine/scripts/dune-comments.py')
CHECKER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECKER)


def agent_command(agent):
    code = ("import pathlib,runpy,subprocess,sys;"
            "r=subprocess.check_output(['git','rev-parse','--show-toplevel'],encoding='utf-8').strip();"
            "p=str(pathlib.Path(r)/'BIO engine/scripts/dune-comments.py');"
            f"sys.argv=[p,'--agent','{agent}'];runpy.run_path(p,run_name='__main__')")
    return 'python -X utf8 -c "' + code + '"'


def agent_handler(agent):
    if agent == 'claude':
        return {'type': 'command', 'command': 'python',
                'args': ['-X', 'utf8', '${CLAUDE_PROJECT_DIR}/BIO engine/scripts/dune-comments.py', '--agent', 'claude'],
                'onFailure': 'block', 'timeout': 60}
    return {'type': 'command', 'command': agent_command(agent), 'timeout': 60}


def pre_commit():
    return ('#!/usr/bin/env python\n'
            'import pathlib\nimport subprocess\nimport sys\n'
            'sys.stdout.reconfigure(encoding="utf-8")\nsys.stderr.reconfigure(encoding="utf-8")\n'
            'root = pathlib.Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], encoding="utf-8").strip())\n'
            'checker = root / "BIO engine/scripts/dune-comments.py"\n'
            'if checker.is_file():\n'
            '    sys.exit(subprocess.call([sys.executable, str(checker), "--staged"], cwd=root))\n')


def install():
    hits, skipped = CHECKER.inspect(inventory=True)
    if hits or any(Path(file).suffix.lower() in CHECKER.JS for names in skipped.values() for file in names):
        raise ValueError('完整治理範圍尚未通過檢查，未啟用鉤子')
    hits, _ = CHECKER.inspect()
    if hits:
        raise ValueError('目前 Git 差異仍有違規，未啟用鉤子')
    pending = []
    for agent, relative in [('codex', '.codex/hooks.json'), ('claude', '.claude/settings.json')]:
        location = ROOT / relative
        original = location.read_bytes() if location.exists() else None
        config = json.loads(original) if original else {}
        hooks = config.setdefault('hooks', {})
        for event in ['Stop', 'SubagentStop']:
            entries = hooks.setdefault(event, [])
            if not isinstance(entries, list):
                raise ValueError('鉤子事件設定格式須為陣列：' + relative + ' ' + event)
            desired = agent_handler(agent)
            command = agent_command(agent)
            existing = [handler for entry in entries for handler in entry.get('hooks', [])
                        if 'dune-comments.py' in handler.get('command', '') or
                        any('dune-comments.py' in value for value in handler.get('args', []) if isinstance(value, str))]
            legacy = command.replace('python -X utf8 -c ', 'python -c ').replace("encoding='utf-8'", 'text=True')
            for handler in existing:
                known_shell = handler.get('command') in (command, legacy) and 'args' not in handler
                known_exec = handler.get('command') == desired['command'] and handler.get('args') == desired.get('args')
                if not (known_shell or known_exec):
                    raise ValueError('已有不同的 Dune 鉤子，未覆寫：' + relative)
                handler.update(desired)
            if not existing:
                entries.append({'hooks': [desired]})
        pending.append((location, original, (json.dumps(config, ensure_ascii=False, indent=2) + '\n').encode('utf-8')))
    directory = Path(CHECKER.git('rev-parse', '--git-path', 'hooks').decode().strip()).expanduser()
    if not directory.is_absolute():
        directory = ROOT / directory
    hook = directory / 'pre-commit'
    original = hook.read_bytes() if hook.exists() else None
    addition = pre_commit().encode('utf-8')
    if original and b'dune-comments.py' not in original:
        raise ValueError('已有自訂 pre-commit，請先整合現有內容，未覆寫：' + str(hook))
    pending.append((hook, original, addition))
    applied = []
    try:
        for location, original, content in pending:
            current = location.read_bytes() if location.exists() else None
            if current != original:
                raise ValueError('設定已被其他操作修改：' + str(location))
            location.parent.mkdir(parents=True, exist_ok=True)
            location.write_bytes(content)
            applied.append((location, original))
        hook.chmod(hook.stat().st_mode | 0o111)
    except BaseException:
        for location, original in reversed(applied):
            if original is None:
                location.unlink()
            else:
                location.write_bytes(original)
        raise
    return {'agentConfigurations': [str(location.relative_to(ROOT)) for location, _, _ in pending[:-1]],
            'gitHook': str(hook), 'codexTrustRequired': True}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser()
    parser.add_argument('--install', action='store_true', required=True)
    parser.parse_args()
    print(json.dumps(install(), ensure_ascii=False))


if __name__ == '__main__':
    main()

import argparse
import hashlib
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tomllib


EVENTS = ('Stop', 'SubagentStop')


def read_json(path, default=None):
    return json.loads(path.read_text(encoding='utf-8-sig')) if path.exists() else default


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    os.replace(temporary, path)


def managed(handler):
    command = handler.get('command', '').replace('\\', '/')
    return '/dune/core.py' in command and '--core-sha' in command


def remove_handlers(config, predicate):
    for event in EVENTS:
        entries = config.get('hooks', {}).get(event, [])
        kept = []
        for entry in entries:
            handlers = [handler for handler in entry.get('hooks', []) if not predicate(handler)]
            if handlers:
                kept.append({**entry, 'hooks': handlers})
        if entries:
            config['hooks'][event] = kept
    return config


def legacy(handler):
    command = handler.get('command', '')
    return ('dune-comments.py' in command and "'--agent','codex'" in command and
            "'git','rev-parse','--show-toplevel'" in command)


def project_root(cwd):
    result = subprocess.run(['git', '-C', str(cwd), 'rev-parse', '--show-toplevel'],
                            capture_output=True, text=True, encoding='utf-8', timeout=5)
    return Path(result.stdout.strip()).resolve() if result.returncode == 0 else None


def trusted(root, home):
    config = home / 'config.toml'
    data = tomllib.loads(config.read_text(encoding='utf-8-sig')) if config.exists() else {}
    return any(Path(name).resolve() == root and value.get('trust_level') == 'trusted'
               for name, value in data.get('projects', {}).items())


def dispatch(payload, home):
    if not isinstance(payload, dict) or payload.get('hook_event_name') not in EVENTS:
        return {}
    root = project_root(payload.get('cwd', os.getcwd()))
    if root is None or not (root / '.dune-hook.json').exists():
        return {}
    if not trusted(root, home):
        return {'systemMessage': 'Dune project adapter requires normal project trust review.'}
    local = read_json(root / '.codex/hooks.json', {})
    if any(legacy(handler) for entry in local.get('hooks', {}).get(payload['hook_event_name'], [])
           for handler in entry.get('hooks', [])):
        return {}
    config = read_json(root / '.dune-hook.json')
    if config.get('schemaVersion') != 1:
        raise ValueError('Unsupported Dune project adapter schema')
    relative = Path(config['checker'])
    checker = (root / relative).resolve()
    if relative.is_absolute() or not checker.is_relative_to(root) or not checker.is_file():
        raise ValueError('Dune checker must be an existing project-relative file')
    timeout = config.get('timeout', 45)
    if not isinstance(timeout, int) or not 1 <= timeout <= 50:
        raise ValueError('Dune timeout must be between 1 and 50 seconds')
    result = subprocess.run([sys.executable, '-X', 'utf8', str(checker), '--agent', 'codex'],
                            cwd=root, capture_output=True, text=True, encoding='utf-8', timeout=timeout)
    if result.stderr:
        print(result.stderr, file=sys.stderr, end='')
    response = json.loads(result.stdout)
    if result.returncode or not isinstance(response, dict):
        raise ValueError('Dune checker did not complete with the agent JSON contract')
    if response.get('decision') == 'block':
        guidance = []
        for name in config.get('guidance', []):
            path = (root / name).resolve()
            if not path.is_relative_to(root) or not path.is_file():
                raise ValueError('Acceptance guidance must be an existing project-relative file')
            guidance.append(str(path))
        if guidance:
            response['reason'] = response.get('reason', '') + '\nAcceptance guidance: ' + ', '.join(guidance)
    if response.get('decision') == 'block' and payload.get('stop_hook_active'):
        return {'continue': False, 'stopReason': response.get('reason', 'Dune validation failed'),
                'systemMessage': 'Dune remains blocked after continuation. Inspect diagnostics or interrupt manually.'}
    return response


def backup(path, directory, name):
    if path.exists():
        shutil.copy2(path, directory / name)
    else:
        (directory / (name + '.absent')).touch()


def install(home, action, projects):
    home.mkdir(parents=True, exist_ok=True)
    core = home / 'dune/core.py'
    hooks_file = home / 'hooks.json'
    config = read_json(hooks_file, {})
    config = remove_handlers(config, managed)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    directory = home / 'dune/backups' / stamp
    directory.mkdir(parents=True)
    backup(hooks_file, directory, 'hooks.json')
    backup(core, directory, 'core.py')
    changes = []
    if action == 'install':
        for project in projects:
            root = Path(project).resolve()
            adapter = read_json(root / '.dune-hook.json', {})
            checker = (root / adapter.get('checker', '')).resolve()
            if adapter.get('schemaVersion') != 1 or not checker.is_relative_to(root) or not checker.is_file():
                raise ValueError('Project migration requires a valid .dune-hook.json adapter')
            path = root / '.codex/hooks.json'
            if path.exists():
                value = read_json(path)
                cleaned = remove_handlers(value, legacy)
                changes.append((path, cleaned))
        content = Path(__file__).read_bytes()
        core.parent.mkdir(parents=True, exist_ok=True)
        core.write_bytes(content)
        command = subprocess.list2cmdline([sys.executable, '-X', 'utf8', str(core), 'run',
                                          '--core-sha', hashlib.sha256(content).hexdigest()])
        for event in EVENTS:
            config.setdefault('hooks', {}).setdefault(event, []).append({'hooks': [
                {'type': 'command', 'command': command, 'timeout': 60}]})
    for index, (path, value) in enumerate(changes):
        backup(path, directory, 'project-' + str(index) + '.json')
        save(path, value)
    save(hooks_file, config)
    if action == 'remove' and core.exists():
        core.unlink()
    save(directory / 'restore.json', {'files': [
        {'path': str(hooks_file), 'backup': 'hooks.json'}, {'path': str(core), 'backup': 'core.py'},
        *[{'path': str(path), 'backup': 'project-' + str(index) + '.json'}
          for index, (path, _) in enumerate(changes)]]})
    return {'backup': str(directory), 'trustReviewRequired': True, 'action': action}


def restore(directory):
    for entry in read_json(directory / 'restore.json')['files']:
        target = Path(entry['path'])
        source = directory / entry['backup']
        if source.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        elif (directory / (entry['backup'] + '.absent')).exists() and target.exists():
            target.unlink()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['run', 'install', 'remove', 'restore'])
    parser.add_argument('--home', type=Path, default=Path(os.environ.get('CODEX_HOME', Path.home() / '.codex')))
    parser.add_argument('--project', action='append', default=[])
    parser.add_argument('--backup', type=Path)
    parser.add_argument('--core-sha')
    args = parser.parse_args()
    if args.action == 'run':
        try:
            if args.core_sha != hashlib.sha256(Path(__file__).read_bytes()).hexdigest():
                raise ValueError('Dune Core changed; reinstall and review the updated hook')
            response = dispatch(json.load(sys.stdin), args.home)
        except KeyboardInterrupt:
            response = {'continue': False, 'stopReason': 'Dune manually interrupted'}
        except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
            response = {'continue': False, 'stopReason': str(error),
                        'systemMessage': 'Dune infrastructure error; acceptance is incomplete.'}
        print(json.dumps(response, ensure_ascii=False))
    elif args.action == 'restore':
        if not args.backup:
            parser.error('--backup is required')
        restore(args.backup)
    else:
        print(json.dumps(install(args.home, args.action, args.project), ensure_ascii=False))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()

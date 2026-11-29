import argparse
import ast
import difflib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tokenize


ROOT = Path(__file__).resolve().parents[2]
MESSAGE = '禁止用注释解释临时补丁或提醒下一个 Agent，请通过命名、类型或测试表达意图并直接修复根因。'
JS = {'.js', '.cjs', '.mjs', '.jsx', '.ts', '.cts', '.mts', '.tsx'}
SOURCES = JS | {'.py', '.go', '.java', '.ps1'}
JS_UNSUPPORTED = None
EXCLUDED_ROOTS = ('參考資料', '@自動化BIO Preview', '開發資料', '開發資料/logs', '開發資料/review', '.obsidian/plugins')


def in_scope(file):
    normalized = file.replace('\\', '/').casefold()
    parts = normalized.split('/')
    return 'node_modules' not in parts and not any(
        normalized == root.casefold() or normalized.startswith(root.casefold() + '/') for root in EXCLUDED_ROOTS)


def git(*args):
    result = subprocess.run(['git', '-C', str(ROOT), *args], capture_output=True, check=True)
    return result.stdout


def files():
    names = git('ls-files', '--cached', '--others', '--exclude-standard', '-z', '--',
                '.', ':(exclude)**/node_modules/**', ':(exclude)node_modules/**')
    return sorted({os.fsdecode(name) for name in names.split(b'\0') if name and in_scope(os.fsdecode(name))})


def changed_lines(file, staged):
    args = ['diff', '--no-ext-diff', '--no-color', '--unified=0']
    args += ['--cached'] if staged else ['HEAD']
    diff = git(*args, '--', file).decode('utf-8', 'replace')
    lines = set()
    for start, count in re.findall(r'^@@ .*?\+(\d+)(?:,(\d+))? @@', diff, re.MULTILINE):
        lines.update(range(int(start), int(start) + int(count or '1')))
    return lines


def ranges(file, data):
    global JS_UNSUPPORTED
    if Path(file).suffix.lower() in JS:
        if JS_UNSUPPORTED:
            return {'unsupported': JS_UNSUPPORTED}
        result = subprocess.run(['node', str(ROOT / 'BIO engine/scripts/dune-syntax.cjs')],
                                input=json.dumps({'root': str(ROOT), 'file': file,
                                                  'text': data.decode('utf-8')}).encode('utf-8'),
                                capture_output=True)
        if result.returncode:
            raise ValueError(result.stderr.decode('utf-8', 'replace').strip())
        parsed = json.loads(result.stdout)
        JS_UNSUPPORTED = parsed.get('unsupported')
        return parsed
    if Path(file).suffix.lower() != '.py':
        return {'unsupported': '缺少此語言的標準詞法器整合'}
    encoding, _ = tokenize.detect_encoding(io.BytesIO(data).readline)
    if encoding not in ('utf-8', 'utf-8-sig'):
        return {'unsupported': '目前工具只處理 UTF-8 Python 原始碼'}
    text = data.decode('utf-8-sig')
    tree = ast.parse(text, filename=file)
    rows = text.splitlines(keepends=True)
    offsets = [len(data) - len(text.encode('utf-8'))]
    for row in rows:
        offsets.append(offsets[-1] + len(row.encode('utf-8')))
    found = []
    for token in tokenize.generate_tokens(io.StringIO(text).readline):
        if token.type != tokenize.COMMENT:
            continue
        row, column = token.start
        if row == 1 and column == 0 and token.string.startswith('#!'):
            continue
        if row <= 2 and re.search(r'coding[:=]\s*[-\w.]+', token.string):
            continue
        start = offsets[row - 1] + len(rows[row - 1][:column].encode('utf-8'))
        end = offsets[token.end[0] - 1] + len(rows[token.end[0] - 1][:token.end[1]].encode('utf-8'))
        found.append({'start': start, 'end': end, 'line': row, 'endLine': token.end[0]})
    for node in ast.walk(tree):
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            found.append({'start': offsets[node.lineno - 1] + node.col_offset,
                          'end': offsets[node.end_lineno - 1] + node.end_col_offset,
                          'line': node.lineno, 'endLine': node.end_lineno})
    return {'ranges': found}


def inspect(staged=False, inventory=False):
    hits = []
    skipped = {}
    untracked = set(os.fsdecode(value) for value in
                    git('ls-files', '--others', '--exclude-standard', '-z').split(b'\0') if value)
    for file in files():
        if Path(file).suffix.lower() not in SOURCES:
            continue
        if staged:
            result = subprocess.run(['git', '-C', str(ROOT), 'show', ':' + file], capture_output=True)
            if result.returncode:
                continue
            data = result.stdout
        else:
            location = ROOT / file
            if not location.is_file():
                continue
            data = location.read_bytes()
        affected = None if inventory or file in untracked else changed_lines(file, staged)
        if affected == set():
            continue
        result = ranges(file, data)
        if 'unsupported' in result:
            skipped.setdefault(result['unsupported'], []).append(file)
            continue
        for value in result['ranges']:
            if affected is None or any(line in affected for line in range(value['line'], value['endLine'] + 1)):
                hits.append(f"{file}:{value['line']}: {MESSAGE}")
    return hits, skipped


def emit_result(message, agent):
    if agent == 'windsurf':
        if message:
            print(message, file=sys.stderr)
        return 2 if message else 0
    if agent:
        response = {}
        if message:
            response = {'followup_message': message} if agent == 'cursor' else {
                'decision': 'deny' if agent == 'gemini' else 'block', 'reason': message}
        print(json.dumps(response, ensure_ascii=False))
        return 0
    if message:
        print(message)
    return 1 if message else 0


def inspect_proposed(payload):
    if not isinstance(payload, dict):
        raise ValueError('pre_write_code 輸入須為 JSON 物件')
    info = payload.get('tool_info')
    if not isinstance(info, dict) or not isinstance(info.get('file_path'), str) or not info['file_path'].strip():
        raise ValueError('pre_write_code 缺少 tool_info.file_path')
    location = (ROOT / info['file_path']).resolve()
    file = location.relative_to(ROOT).as_posix()
    if not in_scope(file) or location.suffix.lower() not in SOURCES:
        return [], {}
    before = location.read_text(encoding='utf-8') if location.exists() else ''
    if isinstance(info.get('content'), str):
        after = info['content']
    else:
        after = before
        edits = info.get('edits')
        if not isinstance(edits, list) or not edits:
            raise ValueError('pre_write_code 缺少 content 或 edits')
        for edit in edits:
            if not isinstance(edit, dict) or not all(isinstance(edit.get(key), str) for key in ('old_string', 'new_string')):
                raise ValueError('pre_write_code edits 須有 old_string 與 new_string')
            old = edit['old_string']
            if not old and not after:
                after = edit['new_string']
            elif not old or after.count(old) != 1:
                raise ValueError('pre_write_code 無法唯一套用編輯')
            else:
                after = after.replace(old, edit['new_string'], 1)
    result = ranges(file, after.encode('utf-8'))
    if 'unsupported' in result:
        return [], {result['unsupported']: [file]}
    added = set()
    changes = difflib.SequenceMatcher(a=before.splitlines(), b=after.splitlines(), autojunk=False)
    for tag, _, _, start, end in changes.get_opcodes():
        if tag in ('replace', 'insert'):
            added.update(range(start + 1, end + 1))
    hits = [f"{file}:{value['line']}: {MESSAGE}" for value in result['ranges']
            if any(line in added for line in range(value['line'], value['endLine'] + 1))]
    return hits, {}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser()
    parser.add_argument('--inventory', action='store_true')
    parser.add_argument('--staged', action='store_true')
    parser.add_argument('--agent', choices=['cursor', 'claude', 'codex', 'copilot', 'gemini', 'windsurf'])
    args = parser.parse_args()
    if args.agent and (args.inventory or args.staged):
        return emit_result(MESSAGE + '\nAgent 模式不可搭配 inventory 或 staged', args.agent)
    try:
        if args.agent == 'windsurf':
            hits, skipped = inspect_proposed(json.load(sys.stdin))
        else:
            hits, skipped = inspect(args.staged, args.inventory)
        for reason, names in skipped.items():
            print(f'SKIPPED {len(names)} files: {reason}', file=sys.stderr)
            if args.inventory:
                for file in names:
                    print('  ' + file, file=sys.stderr)
        if not args.inventory and any(Path(file).suffix.lower() in JS for names in skipped.values() for file in names):
            return emit_result(MESSAGE + '\nJS／TS 治理需要已安裝的 TypeScript 或 Babel 解析器，請恢復解析器後重試', args.agent)
        message = '\n'.join(hits)
        if args.agent:
            return emit_result(message, args.agent)
        if message:
            print(message)
        print('CHECK COMPLETE' + (' WITH SKIPPED LANGUAGES' if skipped else ''))
        return 1 if hits and not args.inventory else 0
    except (OSError, ValueError, SyntaxError, tokenize.TokenError, subprocess.CalledProcessError) as error:
        return emit_result(MESSAGE + '\n' + str(error), args.agent)


if __name__ == '__main__':
    sys.exit(main())

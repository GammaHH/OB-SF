import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('dune_check', ROOT / 'BIO engine/scripts/dune-comments.py')
CHECKER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECKER)
DOCUMENT = ROOT / 'BIO engine/DUNE-架構與相容性筆記.md'


def analyze(file, data):
    result = subprocess.run(['node', str(ROOT / 'BIO engine/scripts/dune-syntax.cjs')],
                            input=json.dumps({'root': str(ROOT), 'file': file,
                                              'text': data.decode('utf-8'), 'semantic': True}).encode('utf-8'),
                            capture_output=True, check=True)
    parsed = json.loads(result.stdout)
    if not parsed.get('semanticHash'):
        raise ValueError('解析器未提供語意驗證結果：' + file)
    return parsed


TEST_BATCHES = {'tests-pipeline': 'tests/minecraft-vanilla-pipeline/',
                'tests-templater': 'tests/templater-characterization/'}


def selected_module(file, batch):
    prefixes = {'slimefun': 'BIO engine/BIO 相關模組/Slimefun解析器模塊/',
                'mc': 'BIO engine/BIO 相關模組/MC解析器模塊/',
                'v4': 'BIO engine/BIO 相關模組/搜尋介面模塊/', 'cli': 'BIO engine/scripts/', **TEST_BATCHES}
    return batch == 'diff' or file.startswith(prefixes[batch])


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser()
    parser.add_argument('--batch', choices=['diff', 'slimefun', 'mc', 'v4', 'cli', *TEST_BATCHES], required=True)
    parser.add_argument('--logs', required=True)
    args = parser.parse_args()
    logs = (ROOT / args.logs).resolve()
    logs.relative_to((ROOT / '開發資料/logs').resolve())
    batch_dir = logs / args.batch
    batch_dir.mkdir(parents=True, exist_ok=False)
    original_doc = DOCUMENT.read_bytes() if DOCUMENT.exists() else None
    plan = []
    for file in CHECKER.files():
        if Path(file).suffix.lower() not in CHECKER.JS or not selected_module(file, args.batch):
            continue
        location = ROOT / file
        if not location.is_file():
            continue
        before = location.read_bytes()
        parsed = analyze(file, before)
        added = CHECKER.changed_lines(file, False) if args.batch == 'diff' else None
        tracked = CHECKER.git('ls-files', '--', file)
        removals = [value for value in parsed['ranges'] if args.batch != 'diff' or not tracked or
                    any(line in added for line in range(value['line'], value['endLine'] + 1))]
        if not removals:
            continue
        intervals = []
        for value in sorted(removals, key=lambda item: (item['start'], -item['end'])):
            start, end = value['start'], value['end']
            if intervals and start < intervals[-1][1]:
                if end > intervals[-1][1]:
                    raise ValueError('解析器提供部分重疊的刪除範圍：' + file)
                continue
            intervals.append((start, end, value['kind']))
        after = before
        for start, end, kind in reversed(intervals):
            original = before[start:end]
            replacement = bytes(value for value in original if value in (10, 13))
            if not replacement and kind == 'comment' and original.startswith(b'/*'):
                replacement = b' '
            after = after[:start] + replacement + after[end:]
        checked = analyze(file, after)
        if parsed['semanticHash'] != checked['semanticHash']:
            raise ValueError('AST 語意發生變更，未寫入：' + file)
        backup = batch_dir / 'before' / file
        backup.parent.mkdir(parents=True, exist_ok=True)
        backup.write_bytes(before)
        plan.append({'file': file, 'before': before, 'after': after,
                     'ranges': removals, 'semanticHash': parsed['semanticHash'],
                     'preserved': parsed.get('preserved', [])})
    notes = [original_doc.decode('utf-8') if original_doc else
             '# Dune 治理與原始註解紀錄\n\n'
             '本文件保留從 OB-SF 自行維護的 JavaScript 移出的原始註解與說明字串。'
             '每筆位置對應該批清理前的檔案。授權聲明、編譯指令與執行語意由解析器辨識並保留。\n\n'
             '共用範圍由 dune-comments.py 的 in_scope 管理。參考資料及其所有子目錄、'
             '依賴套件、第三方插件與生成輸出均排除。Java 與 PowerShell 的專案原始碼'
             '暫未接入原生解析器，後續另行評估。\n']
    notes.append('\n## 批次 ' + args.batch + '\n')
    for item in plan:
        notes.append('\n### ' + item['file'] + '\n')
        for value in item['ranges']:
            text = item['before'][value['start']:value['end']].decode('utf-8')
            fence = '`' * max(4, max((len(part) for part in text.split() if set(part) == {'`'}), default=0) + 1)
            notes.append('\n原行號 ' + str(value['line']) + '\n\n' + fence + 'text\n' + text + '\n' + fence + '\n')
    new_doc = ''.join(notes).encode('utf-8')
    applied = []
    try:
        for item in plan:
            location = ROOT / item['file']
            if location.read_bytes() != item['before']:
                raise ValueError('檔案已被其他操作修改：' + item['file'])
            location.write_bytes(item['after'])
            applied.append(item)
        if (DOCUMENT.read_bytes() if DOCUMENT.exists() else None) != original_doc:
            raise ValueError('治理文件已被其他操作修改')
        DOCUMENT.write_bytes(new_doc)
        for item in plan:
            if analyze(item['file'], (ROOT / item['file']).read_bytes())['semanticHash'] != item['semanticHash']:
                raise ValueError('寫入後語意驗證失敗：' + item['file'])
        tests = sorted((ROOT / 'tests').rglob('*.test.cjs'))
        if not tests:
            raise ValueError('找不到原有回歸測試')
        subprocess.run(['node', '--test', '--test-concurrency=1', *map(str, tests)], cwd=ROOT, check=True)
    except BaseException:
        for item in reversed(applied):
            location = ROOT / item['file']
            if location.read_bytes() == item['after']:
                location.write_bytes(item['before'])
            else:
                print('保留並行修改，請比對批次備份：' + item['file'], file=sys.stderr)
        if DOCUMENT.exists() and DOCUMENT.read_bytes() == new_doc:
            if original_doc is None:
                DOCUMENT.unlink()
            else:
                DOCUMENT.write_bytes(original_doc)
        raise
    summary = {'batch': args.batch, 'files': len(plan), 'removed': sum(len(item['ranges']) for item in plan),
               'filesVerified': [{'path': item['file'], 'semanticHash': item['semanticHash'],
                                  'beforeSHA256': hashlib.sha256(item['before']).hexdigest(),
                                  'afterSHA256': hashlib.sha256(item['after']).hexdigest(),
                                  'preserved': item['preserved']} for item in plan]}
    (batch_dir / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == '__main__':
    main()

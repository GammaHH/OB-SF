import json,sys,subprocess,hashlib,shutil,pathlib,os
P=pathlib.Path
here=P(__file__).resolve().parent
jdk,base,out=map(lambda s:P(s).resolve(),sys.argv[1:4])
out.mkdir()
java=jdk/'bin/java.exe'
javac=jdk/'bin/javac.exe'
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(folder,stage,cmd):
    with (folder/(stage+'.out')).open('wb') as stdout,(folder/(stage+'.err')).open('wb') as stderr:
        code=subprocess.run(cmd,cwd=folder,stdout=stdout,stderr=stderr,timeout=45).returncode
    (folder/(stage+'.result')).write_text(str(code))
    return code
report=[]
for row in json.loads((here/'changes.json').read_text(encoding='utf8')):
    tag,before,after,want=row[:4]
    test=row[4] if len(row)>4 else 'Suite'
    source=(row[5] if len(row)>5 else 'Bridge')+'.java'
    text=(here/'src'/source).read_text(encoding='utf8')
    assert text.count(before)==1,(tag,text.count(before))
    d=out/tag;d.mkdir()
    if test=='Suite' or test.endswith('Charge'):shutil.copytree(base/'input',d/'input')
    shutil.copytree(base/'classes',d/'classes')
    shutil.copyfile(base/'sites.txt',d/'sites.txt')
    (d/source).write_text(text.replace(before,after),encoding='utf8')
    if run(d,'compile',[javac,'-proc:none','-cp','classes','-d','classes',source]):
        raise RuntimeError(tag+' compilation error')
    (d/'bridge-pins.txt').write_text(''.join(f'{p.name} {digest(p)}\n' for p in sorted((d/'classes').glob('Bridge*.class'))))
    cp=os.pathsep.join(['classes']+[str(p) for p in sorted((base/'input').glob('*.jar'))])
    cmd=[java,'-XX:+DisableAttachMechanism','-Xverify:all']
    if test=='Suite':
        cmd+=['-Xbootclasspath/a:classes','-cp',cp,'Suite',str(base/'input'),digest(d/'classes/Bridge.class')]
    else:cmd+=['-Xint','-Xss384k','-cp',cp,'PairTests',test]
    rc=run(d,'test',cmd)
    err=(d/'test.err').read_text(errors='replace')
    match=rc==1 and want in err.splitlines()[0] if err else False
    line=next((s.strip() for s in err.splitlines() if '.java:' in s and 'Suite.ok(' not in s),'-')
    status='KILLED' if match else 'CHECK'
    report.append([tag,status,test,want,err.splitlines()[0][:200] if err else 'no stderr',line])
    print(tag,status,flush=True)
(out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
if any(x[1]!='KILLED' for x in report):sys.exit(1)


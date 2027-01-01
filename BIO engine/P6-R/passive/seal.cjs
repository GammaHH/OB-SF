'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const sum=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex')
const jars=['Slimefun-5.0.0-UNOFFICIAL.jar','ExoticGarden-1.7.3.7.jar','Supreme-1.0.5.jar',
  'Networks-1.0.2.9.jar','InfinityExpansion-1.1.3.10.jar','DynaTech-1.0.3.9.jar','PassiveDiscovery.jar']
const names=jars.slice(0,-1).map(x=>x.split('-')[0])
const versions={Slimefun:'5.0.0-UNOFFICIAL',ExoticGarden:'1.7.3.7',Supreme:'1.0.5',Networks:'1.0.2.9',InfinityExpansion:'1.1.3.10',DynaTech:'1.0.3.9',PassiveDiscovery:'0.1.0'}
const files=[...jars,...names.map(n=>n+'/config.yml'),'Slimefun/Items.yml']
function baseline(dir) {
  return Object.fromEntries(files.map(key=>{
    const f=path.join(dir,key),st=fs.lstatSync(f)
    assert(st.isFile()&&st.size<=128*1024*1024)
    return [key,sum(fs.readFileSync(f))]
  }))
}
function segments(raw) {
  const result=[]
  let offset=0,start=0,n=0,previous=Buffer.alloc(0)
  while(offset<raw.length) {
    const next=raw.indexOf(10,offset)
    assert(next>=offset&&next-offset<131072,'line framing')
    offset=next+1
    if(++n%128===0||offset===raw.length) {
      const digest=sum(Buffer.concat([previous,raw.subarray(start,offset)]))
      result.push(digest)
      previous=Buffer.from(digest,'hex')
      start=offset
    }
  }
  return {lines:n,segments:result}
}
function verify(raw,receiptBytes,pin,sourceBytes,sourcePin,db) {
  assert.equal(sum(receiptBytes),pin,'external seal pin')
  assert.equal(sum(sourceBytes),sourcePin,'external baseline pin')
  const receipt=JSON.parse(receiptBytes),expected=JSON.parse(sourceBytes)
  assert.equal(receipt.schema,2)
  const begin=JSON.parse(raw.subarray(0,raw.indexOf(10)))
  assert.equal(begin.data.schema,2)
  assert.equal(receipt.session,begin.session)
  assert.match(begin.session,/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/)
  assert.equal(begin.data.paper,'26.1.2.build.74-stable','Paper version drift')
  assert.deepEqual(begin.data.versions,versions,'plugin version drift')
  for(const plugin of [...names,'PassiveDiscovery']) assert(begin.data.versions[plugin]?.length,'missing plugin '+plugin)
  assert.deepEqual(Object.keys(expected).sort(),[...files].sort())
  for(const file of files) assert.match(expected[file],/^[a-f0-9]{64}$/)
  assert.deepEqual(receipt.sources,expected,'source drift')
  assert.equal(expected[jars[0]],'ba24c1eb2a5b148c4387457fa4dcfc710e48b0a9281cf5868715a3fa8807c4fc')
  for(const [i,name] of names.entries()) if(i) assert.equal(expected[jars[i]],db.jars[name],name)
  const actual=segments(raw)
  assert.equal(receipt.lines,actual.lines)
  assert.deepEqual(receipt.segments,actual.segments,'segment chain')
  return {sealSHA256:pin,baselineSHA256:sourcePin,segments:actual.segments.length}
}
module.exports={versions,sum,baseline,segments,verify,files,names,jars}
if(require.main===module) {
  const [dir,out]=process.argv.slice(2)
  const bytes=JSON.stringify(baseline(dir))
  fs.writeFileSync(out,bytes,{flag:'wx'})
  console.log(sum(bytes))
}

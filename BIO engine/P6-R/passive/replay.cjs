'use strict'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const matrixHash = '52b874869e36ee3888f7b5a145ab74520eb0e841d653aba8e79b114268fd3158'
const rowKey = r => [r.addon,r.kind,r.index].join('/')
const counts = {infinityexpansion:146,dynatech:123,exoticgarden:264,supreme:510,networks:64}
const research = JSON.parse(fs.readFileSync(path.join(__dirname,'research-inputs.json')))
const manifestHash=hash(JSON.stringify(research))
assert.equal(manifestHash,'b03c16d68741ab66810aa553be25ade2b7c6d435cd1d4e58b428c0f16121f119')
const tools=Object.fromEntries(['replay.cjs','seal.cjs'].map(name=>[name,hash(fs.readFileSync(path.join(__dirname,name)))]))
function checkedInput(addon,ext,bytes) {
  const pin=research.sources[addon]
  const text=bytes.toString('utf8').replaceAll('\r\n','\n')
  assert.equal(hash(text),pin.lfSHA256[ext],addon+'.'+ext+' drift')
  const doc=JSON.parse(text)
  assert.equal(doc.addon,addon)
  assert.equal(doc.schema,ext==='expected'?'OB-SF Registration Expectation 1':'OB-SF Addon Forward Candidate 1')
  assert.equal(ext==='expected'?doc.commit:doc.inputs.sources[0].commit,pin.commit)
  return doc
}
function catalog() {
  const bytes=fs.readFileSync(path.join(__dirname,'../COVERAGE-MATRIX-R3.json'))
  assert.equal(hash(bytes),matrixHash,'unexpected P6-R baseline')
  const {rows,summary}=JSON.parse(bytes)
  assert.equal(rows.length,4069)
  const unique=new Set(), sources={}, jars={}, provenance={}
  for(const [addon,n] of Object.entries(counts)) {
    const raw={}
    const load=ext=>{
      const bytes=fs.readFileSync(path.join(__dirname,'../../Addon Forward',addon+'.'+ext+'.json'))
      raw[ext]=hash(bytes)
      return checkedInput(addon,ext,bytes)
    }
    const c=load('candidates'), e=load('expected')
    provenance[addon]={...research.sources[addon],rawSHA256:raw,schemas:[c.schema,e.schema],
      coreCommit:e.environment.sf5Commit,coreJar:e.environment.jarSha256,addonJar:c.inputs.jar.sha256}
    const items=new Set(c.items.map(x=>x.id))
    assert.equal(items.size,n)
    assert.deepEqual(items,new Set(e.registrations.map(x=>x.id)))
    for(const j of e.jars) jars[j.plugin]=j.sha256
    for(const k of Object.keys(summary)) {
      const records=k.split('.').reduce((o,f)=>o?.[f],c)??[]
      records.forEach((v,i)=>sources[[addon,k,i].join('/')]=v)
    }
  }
  for(const r of rows) {
    const k=rowKey(r)
    assert.deepEqual(r.record,sources[k],k)
    if(r.kind!=='coreDerived.routes') assert(!unique.has(k))
    unique.add(k)
  }
  assert.deepEqual(unique,new Set(Object.keys(sources)))
  assert.equal(unique.size,4020)
  for(const [kind,n] of Object.entries(summary))
    assert.equal(new Set(rows.filter(r=>r.kind===kind).map(rowKey)).size,n)
  const recipes=rows.filter(r=>r.kind==='processes').map(r=>({...r.record,key:rowKey(r)}))
  return {matrixHash,summary,jars,provenance,recipes,sourceRecipesSHA256:hash(JSON.stringify(recipes)),
    items:new Set(rows.filter(r=>r.kind==='items').map(r=>r.record.id))}
}
function bag(items) {
  const b=new Map()
  for(const i of items) {
    assert(typeof i.id==='string' && i.id && Number.isSafeInteger(i.qty) && i.qty>0)
    b.set(i.id,(b.get(i.id)||0)+i.qty)
  }
  return b
}
const list=b=>Array.from(b,([id,qty])=>({id,qty}))
const equal=(a,b)=>a.size===b.size && contains(a,b) && contains(b,a)
const contains=(a,b)=>[...b].every(([id,n])=>(a.get(id)||0)>=n)
function minus(a,b) {
  return new Map([...a].map(([id,n])=>[id,n-(b.get(id)||0)]).filter(([,n])=>n>0))
}
function supported(r) {
  return Array.isArray(r.inputs)&&Array.isArray(r.outputs)&&r.outputs.length>0&&
    [...r.inputs,...r.outputs].every(i=>i?.id&&Number.isSafeInteger(i.qty)&&i.qty>0)&&
    r.inputs.every(i=>typeof i.consumed==='boolean')
}
function compare(op,recipes) {
  const input=bag(op.inputs),output=bag(op.outputs)
  const pool=recipes.filter(r=>r.machine===op.machine && (!op.mechanism||op.mechanism===r.mechanism))
  if(!pool.length) return {status:'UNKNOWN_MECHANISM'}
  const scores=[]
  for(const r of pool.filter(supported)) {
    const a=bag(r.inputs.filter(i=>i.consumed)), b=bag(r.outputs)
    const sameIn=equal(input,a),sameOut=equal(output,b)
    if(!sameIn&&!sameOut) continue
    const issues=[]
    if(!sameIn) issues.push('INPUT_MISMATCH')
    if(!sameOut) issues.push(output.size&&b.size&&(contains(output,b)||contains(b,output))?
      (output.size!==b.size?'MISSING_BYPRODUCT':'OUTPUT_MISMATCH'):'OUTPUT_MISMATCH')
    if(op.catalysts && !equal(bag(op.catalysts),bag(r.inputs.filter(i=>!i.consumed)))) issues.push('CATALYST_MISMATCH')
    const cost=r.energyPerCraft
    if(Number.isFinite(op.rate)&&Number.isFinite(r.energyPerTick)&&op.rate!==r.energyPerTick) issues.push('ENERGY_MISMATCH')
    if(Number.isFinite(cost)&&Number.isFinite(op.debit)&&cost!==op.debit) issues.push('ENERGY_MISMATCH')
    if(Number.isFinite(r.timing?.ticks)&&Number.isFinite(op.steps)&&op.steps!==r.timing.ticks) issues.push('TIME_MISMATCH')
    scores.push({key:r.key,mechanism:r.mechanism,issues,score:+sameIn + +sameOut,
      ...(issues.includes('MISSING_BYPRODUCT')?{direction:output.size>b.size?'EXTRA_OBSERVED':'MISSING_OBSERVED'}:{})})
  }
  if(!scores.length) return {status:pool.every(supported)?'MISSING_RECIPE_CANDIDATE':'AMBIGUOUS'}
  const max=Math.max(...scores.map(s=>s.score))
  const best=scores.filter(x=>x.score===max)
  if(best.length!==1) return {status:'AMBIGUOUS',alternatives:best.map(x=>x.key)}
  return {...best[0],status:best[0].issues[0]||'MATCH'}
}
function stochastic(r) {
  return /RANDOM|MOB/.test(r.mechanism||'') ||
    Object.keys(r).some(k=>/chance|prob|random/i.test(k)) ||
    (r.outputs||[]).some(o=>o&&Object.keys(o).some(k=>/chance|prob|weight/i.test(k)))
}
function project(op,recipes,before,after) {
  const pool=recipes.filter(r=>r.machine===op.machine)
  const retained=pool.filter(r=>supported(r)&&r.inputs.some(i=>i.consumed&&r.outputs.some(o=>o.id===i.id)))
  if(retained.length) {
    const input=bag(op.inputs),output=bag(op.outputs)
    const possible=[]
    for(const r of retained) {
      const left=bag(r.inputs.filter(i=>i.consumed)),right=bag(r.outputs)
      if(!contains(before,left)) continue
      if(equal(input,minus(left,right))&&equal(output,minus(right,left))) possible.push(r.key)
    }
    if(possible.length) return {status:'AMBIGUOUS',reason:'RETAINED_ID',alternatives:possible}
    const gross=compare({...op,inputs:list(before),outputs:list(after)},pool)
    if(gross.status==='MISSING_BYPRODUCT') return {...gross,reason:'GROSS_ONLY'}
  }
  return compare(op,pool)
}
const seal=require('./seal.cjs')
function replay(raw,db,binding) {
  assert(raw.length<=64*1024*1024 && raw.at(-1)===10,'size or truncated line')
  const lines=raw.toString('utf8').slice(0,-1).split('\n')
  assert(lines.length>=2&&lines.length<=50001)
  const events=lines.map(l=>JSON.parse(l)),first=events[0],end=events.at(-1)
  assert(first.kind==='BEGIN'&&[1,2].includes(first.data.schema)&&first.session&&end.kind==='END','missing envelope')
  let proof=null
  if(first.data.schema===2) {
    assert(binding,'unbound v2')
    proof=seal.verify(raw,binding.receipt,binding.pin,binding.sources,binding.sourcePin,db)
    assert.deepEqual(end.data.drops,{})
  } else {
    assert(!binding,'schema downgrade')
    assert(!first.data.paper&&!first.data.versions,'unbound legacy runtime')
  }
  assert(end.data.written===events.length-1 && end.data.lost===0,'loss')
  assert.equal(end.data.payloadBytes,raw.length-Buffer.byteLength(lines.at(-1))-1)
  const touched=new Set(),machines=new Set(),candidateKeys=new Set(),mechanisms=new Set()
  const gaps=[],moved=new Map(),localBarrier=new Map()
  let omitted=0,barrier=0,filtered=0
  const unknownOwners=new Set(),unlocated=[],observedScopes=new Set(),closed=new Set()
  const rollback=new Set(),prior=new Map(),exchange=new Set(),flow=new Map(),currentGeneration=new Map()
  function recordFlow(e,entries,sign) {
    for(const [id] of entries) {
      for(let t=e.tick-1;t<=e.tick+1;t++) {
        const other=flow.get(JSON.stringify([t,id,-sign]))
        if(other) for(const [scope,seq] of other) if(scope!==e.data.scope) {
          exchange.add(seq);exchange.add(e.seq)
        }
      }
      const k=JSON.stringify([e.tick,id,sign])
      if(!flow.has(k)) flow.set(k,new Map())
      flow.get(k).set(e.data.scope,e.seq)
    }
  }
  for(const e of events) if(e.kind==='STATE') {
    const d=e.data,key=JSON.stringify([d.scope,d.generation])
    if(d.before.slots&&d.after.slots) {
      const left=bag(Object.values(d.before.slots)),right=bag(Object.values(d.after.slots))
      recordFlow(e,minus(left,right),-1)
      recordFlow(e,minus(right,left),1)
    }
    if(!d.before.slots||!d.after.slots) {prior.delete(key);continue}
    if(require('node:util').isDeepStrictEqual(d.before.slots,d.after.slots)) continue
    const old=prior.get(key)
    if(old&&minus(bag(Object.values(old.data.after.slots)),bag(Object.values(old.data.before.slots))).size&&minus(bag(Object.values(old.data.before.slots)),bag(Object.values(old.data.after.slots))).size&&require('node:util').isDeepStrictEqual(old.data.before.slots,d.after.slots)&&old.data.before.slots) {
      rollback.add(old.seq);rollback.add(e.seq)
    }
    prior.set(key,e)
  }
  assert(['TICK_LIMIT','ROW_LIMIT','BYTE_LIMIT','DISABLE'].includes(end.data.stopReason))
  assert(Number.isSafeInteger(end.data.stopTick)&&end.data.stopTick>=end.tick)
  const unattributed=[],energy=[],successfulMachines=new Set()
  const handled=new Map()
  let lastUnknown,lastLocated
  for(const e of events) if(e.kind==='EVENT') {
    const d=e.data
    const manual=d.manual||/InventoryClick|InventoryDrag|CraftItem|InventoryCreative/.test(d.event)
    const unresolvedMove=d.identity==='UNATTRIBUTED'&&/Move|Transfer|Network|Cargo|Hopper/i.test(d.event)
    if((manual&&(!d.top||d.top.startsWith('menu/')))||d.identity==='UNATTRIBUTED')
      unattributed.push({seq:e.seq,tick:e.tick,status:'UNATTRIBUTED',manual:!!manual,transfer:unresolvedMove,scope:d.top,identity:d.topIdentity,cancelled:d.cancelled})
    if(d.cancelled||d.manual||d.event==='PlayerInteractEvent'||/Network|Transfer|Cargo|Hopper/i.test(d.event)||['InventoryClickEvent','InventoryDragEvent','CraftItemEvent','InventoryCreativeEvent','InventoryMoveItemEvent'].includes(d.event))
      for(const side of [d.source,d.destination,manual?null:d.top,d.actor,d.block].filter(Boolean)) {
        if(!moved.has(side)) moved.set(side,[])
        moved.get(side).push(e)
      }
  }
  const discovery=[], stochasticKeys=new Set(db.recipes.filter(stochastic).map(r=>r.key))
  const latest=new Map(),windows=new Map(),findings=[],metrics=[],transfers=[],signals=[]
  let last=0,cancelled=0
  const known=new Set(db.recipes.map(r=>r.machine).filter(Boolean))
  const touch=x=>{if(x && db.items.has(x.id)) touched.add(x.id)}
  for(const [i,e] of events.entries()) {
    assert(e.seq===i+1&&e.session===first.session&&Number.isSafeInteger(e.tick)&&e.tick>=last,'sequence/session/tick')
    last=e.tick
    if(!i||i===events.length-1) continue
    const d=e.data
    if(e.kind==='FILTERED'){assert(Number.isSafeInteger(d.count)&&d.count>0);filtered+=d.count;continue}
    if(e.kind==='METRIC'){metrics.push(d);continue}
    if(e.kind==='GAP'||e.kind==='UNLOAD') {
      if(e.kind==='UNLOAD'||['EVICT','EXPIRE','POOL_FULL'].includes(d.cause)) closed.add(d.scope)
      if(e.kind==='GAP') gaps.push({seq:e.seq,tick:e.tick,...d})
      if(d.scope&&d.scope!=='*') {
        localBarrier.set(d.scope,e.seq)
        for(const key of windows.keys()) if(key.startsWith(d.scope+'#')) windows.delete(key)
      } else {barrier=e.seq;windows.clear()}
      signals.push(e.seq)
      continue
    }
    if(e.kind==='OMITTED'){assert(Number.isSafeInteger(d.count)&&d.count>0);omitted+=d.count;continue}
    if(e.kind==='EVENT') {
      if((d.manual||/InventoryClick|InventoryDrag|CraftItem|InventoryCreative/.test(d.event))&&d.topIdentity!=='CRAFTING') {
        const gen=currentGeneration.get(d.top)
        const located=d.top && !d.top.startsWith('menu/') && d.identity!=='UNATTRIBUTED' &&
          (!d.topIdentity||d.topIdentity==='INVENTORY_REFERENCE') &&
          (gen!==undefined||(!d.topIdentity&&/^\d+\/-?\d+\/-?\d+\/-?\d+$/.test(d.top))) && !closed.has(d.top)
        if(located) {
          lastLocated=e
          handled.set(d.top+'#'+gen,e)
        } else lastUnknown=e
      }
      if(d.cancelled){cancelled++;continue}
      if(d.actor) {touch(d.item);touch(d.hand);touch(d.cursor)}
      if(/InventoryMoveItemEvent|Transfer|Network|Cargo|Hopper/i.test(d.event)) transfers.push({seq:e.seq,...d})
      else if(d.proposed||d.event==='ItemSpawnEvent'||d.matrix||d.target) signals.push(e.seq)
      continue
    }
    assert.equal(e.kind,'STATE')
    assert(typeof d.scope==='string'&&d.scope&&!d.scope.includes('#')&&Number.isSafeInteger(d.generation)&&d.generation>0)
    const key=d.scope+'#'+d.generation
    if(closed.has(d.scope)) {assert(!latest.has(key),'generation reused');closed.delete(d.scope)}
    assert(d.generation>=(currentGeneration.get(d.scope)??0),'stale generation')
    currentGeneration.set(d.scope,d.generation)
    observedScopes.add(key)
    const prev=latest.get(key)
    assert.deepEqual(d.before,prev?.after??{},'broken state chain')
    assert(Number.isSafeInteger(d.from)&&d.from<=e.tick&&d.from>=(prev?.tick??0))
    latest.set(key,{after:d.after,tick:e.tick,seq:e.seq,baseline:prev?.baseline??e.seq})
    const machine=d.after.machine
    if(machine&&known.has(machine)) machines.add(machine)
    if(machine&&!known.has(machine)) unknownOwners.add(machine)
    if(machine&&!d.after.slots&&!prev) unlocated.push({scope:key,machine,seq:e.seq})
    if(!prev) {
      if(machine&&!known.has(machine)) findings.push({scope:key,seq:e.seq,machine,status:'AMBIGUOUS',
        projection:{status:'UNKNOWN_MECHANISM'},reason:'UNTRACKED_OWNER'})
      continue
    }
    const a=bag(Object.values(d.before.slots||{})),b=bag(Object.values(d.after.slots||{}))
    const inputs=list(minus(a,b)),outputs=list(minus(b,a))
    const chargeDelta=Number.isFinite(d.before.charge)&&Number.isFinite(d.after.charge)?d.after.charge-d.before.charge:null
    if(chargeDelta) energy.push({scope:key,seq:e.seq,delta:chargeDelta,attribution:'UNKNOWN'})
    const changed=d.before.machine!==machine || d.before.block!==d.after.block
    const phase=d.before.operation==='idle'&&d.after.operation!=='idle'?'START_HINT':
      d.after.operation==='idle'&&d.before.operation!=='idle'?'STOP_OR_INTERRUPT_HINT':null
    const pendingOperation=windows.get(key)
    if(pendingOperation?.phase==='START_HINT'&&(!outputs.length&&d.after.operation!==pendingOperation.operationType ||
        d.before.operation!==pendingOperation.operationType || d.after.progress<d.before.progress&&phase!=='STOP_OR_INTERRUPT_HINT'))
      pendingOperation.interrupted=true
    if(!inputs.length&&!outputs.length&&!changed&&phase==='STOP_OR_INTERRUPT_HINT'&&pendingOperation)
      pendingOperation.interrupted=true
    if(!inputs.length&&!outputs.length&&!changed&&!chargeDelta&&!phase) {
      signals.push(e.seq)
      const wear=Object.keys(d.after.slots||{}).filter(k=>d.before.slots?.[k]?.id===d.after.slots[k].id&&
        d.before.slots[k].damage!==d.after.slots[k].damage)
      if(wear.length) findings.push({scope:key,seq:e.seq,wear,status:'AMBIGUOUS'})
      continue
    }
    if(!inputs.length&&!outputs.length&&!changed&&!phase&&chargeDelta) {
      findings.push({scope:key,seq:e.seq,chargeDelta,attribution:'UNKNOWN',status:'AMBIGUOUS'})
      continue
    }
    const op={scope:key,seq:e.seq,from:d.from,tick:e.tick,machine,inputs,outputs,chargeDelta,phase,operationType:d.after.operation,status:'AMBIGUOUS'}
    if(changed) windows.delete(key)
    const movement=moved.get(d.scope)
    const cutoff=Math.max(barrier,localBarrier.get(d.scope)||0)
    const startTick=windows.get(key)?.from??d.from
    const material=inputs.length||outputs.length
    const overlaps=x=>x && x.seq>prev.baseline && x.tick>=d.from-1
    const same=handled.get(key)
    const manualRisk=material && same && same.seq>prev.baseline && same.tick>=startTick-1
    const uncertain=material && overlaps(lastUnknown)
    if(uncertain||manualRisk||material&&overlaps(lastLocated)) {
      op.identity=uncertain?'UNKNOWN_IDENTITY':manualRisk?'SAME_MACHINE':'DIFFERENT_MACHINE'
      op.interactionSeq=(uncertain?lastUnknown:manualRisk?same:lastLocated).seq
      if(uncertain) op.reason='UNATTRIBUTED_MANUAL'
    }
    if(uncertain||manualRisk||rollback.has(e.seq)||exchange.has(e.seq)||!!d.before.slots!==!!d.after.slots||prev.seq<cutoff ||
        movement?.some(x=>x.seq>prev.baseline&&x.seq<e.seq&&x.tick>=startTick)) {
      op.rollbackRisk=rollback.has(e.seq)
      if(op.rollbackRisk&&outputs.length) op.returnStatus='FULL_RETURN'
      op.transferRisk=!!manualRisk||!!movement||exchange.has(e.seq)
      op.gapRisk=prev.seq<cutoff
      windows.delete(key)
    } else if((machine||d.scope.startsWith('menu/'))&&!changed) {
      if(inputs.length&&!outputs.length) {
        const pending=windows.get(key)
        windows.set(key,pending&&e.tick-pending.tick<=1200?
          {...pending,inputs:list(bag([...pending.inputs,...inputs])),lastDebit:e.seq,debitSequences:[...(pending.debitSequences||[pending.seq]),e.seq]}:op)
      }
      if(outputs.length) {
        const start=windows.get(key)
        windows.delete(key)
        if(start&&(!inputs.length||start.partialReturn)&&(e.tick-start.tick<=1200||(!start.interrupted&&start.phase==='START_HINT'&&phase==='STOP_OR_INTERRUPT_HINT'))) {
          const debited=bag([...start.inputs,...inputs]), returned=bag(outputs)
          if(contains(debited,returned)) {
            const remaining=minus(debited,returned)
            op.returnStatus=remaining.size?'PARTIAL_RETURN':'FULL_RETURN'
            if(remaining.size&&phase!=='STOP_OR_INTERRUPT_HINT')
              windows.set(key,{...start,inputs:list(remaining),partialReturn:e.seq})
            op.possibleStart=start.seq
            findings.push(op)
            continue
          }
          op.possibleStart=start.seq
          op.inputs=list(debited)
          if(start.partialReturn) op.partialReturn=start.partialReturn
          op.debitSequences=[...(start.debitSequences||[start.seq]),...(inputs.length?[e.seq]:[])]
        }
        if(machine) {
          op.projection=project(op,db.recipes,a,b)
          const guess=op.projection
          const corroborated=op.possibleStart && start.phase==='START_HINT' && phase==='STOP_OR_INTERRUPT_HINT'
            && start.operationType===d.before.operation && !start.interrupted
          const reason=op.possibleStart?(corroborated?'OPERATION_CORROBORATED':'UNLINKED_TICKS'):
            stochasticKeys.has(guess.key)?'RANDOM_SAMPLE':!op.inputs.length?'OUTPUT_ONLY':null
          if(reason&&guess.status!=='UNKNOWN_MECHANISM'&&!guess.reason)
            op.projection={status:'AMBIGUOUS',reason,hypothesis:reason==='OUTPUT_ONLY'&&guess.status==='MISSING_RECIPE_CANDIDATE'?undefined:guess}
          if(guess.status==='MISSING_RECIPE_CANDIDATE'&&op.inputs.length)
            discovery.push({scope:key,seq:e.seq,start:op.possibleStart,reason:reason||'SINGLE_DELTA',
              status:'AMBIGUOUS',hypothesis:guess.status})
        }
        else {
          const ins=bag(op.inputs),outs=bag(op.outputs)
          const alternatives=db.recipes.filter(r=>supported(r)&&
            equal(outs,bag(r.outputs))&&equal(ins,bag(r.inputs.filter(i=>i.consumed)))).map(r=>r.key)
          op.projection={status:alternatives.length?'AMBIGUOUS':'UNKNOWN_MECHANISM',
            missingLocation:true,alternatives}
        }
        if(op.projection.status==='MATCH'&&op.projection.key) {
          successfulMachines.add(machine)
          candidateKeys.add(op.projection.key)
          mechanisms.add(op.projection.mechanism)
        }
      }
    } else if(changed||inputs.length&&outputs.length) op.projection={status:'UNKNOWN_MECHANISM'}
    findings.push(op)
  }
  const coverage=(s,n)=>({seen:s.size,total:n})
  assert.equal(end.data.gaps,gaps.length)
  return {schema:'OB-SF Probe Research Report 3',session:first.session,source:first.data,rawSHA256:hash(raw),matrixHash,
    governance:{status:'RESEARCH_ONLY',registryEligible:false,approved:false,registryParent:null,
      scope:'BATCH_01_ADDONS_ONLY',includesP5:false,unknownIsDiscovery:false,
      inputs:db.provenance,base:research.base,manifestHash,tools,
      sourceRecipesSHA256:db.sourceRecipesSHA256},
    unknownBehaviorCandidates:findings.filter(f=>f.identity==='UNKNOWN_IDENTITY').map(f=>
      ({scope:f.scope,seq:f.seq,interactionSeq:f.interactionSeq,status:'AMBIGUOUS'})),
    energy,unattributed,
    missingRecipeHypotheses:{total:discovery.length,corroborated:discovery.filter(d=>d.reason==='OPERATION_CORROBORATED').length,
      unlinked:discovery.filter(d=>d.reason==='UNLINKED_TICKS').length,entries:discovery},
    proof, evidenceMode:proof&&!first.data.fixture?'SEALED_OBSERVATION':'SYNTHETIC_OR_UNBOUND',
    untracked:{unknownOwners:[...unknownOwners],withoutInitialSlots:unlocated,filtered,
      unobservedMachineIds:[...known].filter(id=>!machines.has(id)),scopes:observedScopes.size},
    stopReason:end.data.stopReason,stopTick:end.data.stopTick,gaps,omitted,
    partial:gaps.length>0||end.data.stopReason!=='DISABLE',
    coverage:{interactedItems:coverage(touched,db.items.size),machineScopesById:coverage(machines,known.size),successfulMachines:coverage(successfulMachines,known.size),
      recipeCandidates:coverage(candidateKeys,db.recipes.length),
      mechanismCandidates:coverage(mechanisms,new Set(db.recipes.map(r=>r.mechanism)).size)},
    unknown:findings.filter(f=>f.projection?.status==='UNKNOWN_MECHANISM').length,
    unobserved:{status:'UNOBSERVED',keys:db.recipes.filter(r=>!candidateKeys.has(r.key)).map(r=>r.key)},
    executionVerified:0,cancelled,transfers,signals,metrics,findings}
}
function verifyReport(report,raw,binding) {
  assert.deepEqual(report,JSON.parse(JSON.stringify(replay(raw,catalog(),binding))),'stale research report')
}
module.exports={catalog,replay,compare,supported,checkedInput,verifyReport}
if(require.main===module) {
  const [file,out,profile,sourcePin,pin]=process.argv.slice(2)
  assert(file&&out&&fs.statSync(file).size<=64*1024*1024)
  assert(profile&&sourcePin&&pin,'require independently pinned baseline and seal')
  assert(fs.statSync(profile).size<=16384&&fs.statSync(file+'.seal.json').size<=131072)
  const report=replay(fs.readFileSync(file),catalog(),{sources:fs.readFileSync(profile),sourcePin,
    receipt:fs.readFileSync(file+'.seal.json'),pin})
  fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'})
  console.log(report.session,report.coverage,'unknown',report.unknown)
}

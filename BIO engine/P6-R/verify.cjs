'use strict'
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const digest=data=>createHash('sha256').update(data).digest('hex')
const pin='9aa8cbfb3763c3d2543b8b4001419b887becb365e01ac00d61c043d212e82d75'
const sample='665429bd8a7f3c7a483797754dd98937f03fd5567ae99de1a7f681c274fbae15'
function check(ok,code){
 if(!ok)throw Object.assign(new Error(code),{code,execution:'NOT_VERIFIED'})
}
function shape(a,n){check(Array.isArray(a)&&a.length===n,'shape')}
function number(n){return Number.isSafeInteger(n)&&n>=0}
function verify(bytes,external){
 const actual=digest(bytes)
 if(external!==undefined)check(external===actual,'digest')
 const value=JSON.parse(bytes)
 shape(value,7)
 const [schema,target,session,capture,config,operations,totals]=value
 check(schema==='P6R/FIXTURE/2','schema')
 check(target===pin,'target')
 check(JSON.stringify(config)==='[64,7,7,0,1,1,1,1]','config')
 const [capacity,min,cost]=config
 const ids=new Set()
 function unique(id){
  check(typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id),'uuid')
  check(!ids.has(id),'reuse')
  ids.add(id)
 }
 unique(session)
 unique(capture)
 check(Array.isArray(operations)&&operations.length>0,'empty')
 const completed=[]
 let thread
 for(const op of operations){
  shape(op,8)
  const [name,s,c,id,device,status,start,events]=op
  check(s===session&&c===capture,'scope')
  unique(id)
  unique(device)
  shape(status,5)
  for(const [i,k] of ['failures','dropped','abrupt','incomplete','truncated'].entries())check(status[i]===(i===4?false:0),k)
  shape(start,3)
  let [balance,stock,output]=start
  check(start.every(number)&&balance<=capacity&&output<=2,'initial')
  check(Array.isArray(events)&&events.length>0&&events.length<=16,'count')
  let phase=0,mc=-1,tick=-1,ms=-1,incoming=0
  for(const [i,e] of events.entries()){
   shape(e,15)
   const [es,ec,ei,ed,t,seq,p,m,k,time,charge,input,out,flow,debits]=e
   check(es===s&&ec===c&&ei===id&&ed===device,'identity')
   thread??=t
   check(number(t)&&t>0&&thread===t,'thread')
   check(seq===i,'order')
   check([m,k,time].every(number)&&m>mc&&k>tick&&time>ms,'clock')
   if(i>0)check(m-mc===2&&k-tick===1&&time-ms===103,'duration')
   mc=m
   tick=k
   ms=time
   check(({0:[1],1:[2,6,7,9],2:[3],3:[4],4:[5,8]})[phase]?.includes(p),'transition')
   phase=p
   check(number(flow)&&flow<=capacity-balance,'flow')
   balance+=flow
   incoming+=flow
   check(Array.isArray(debits),'ledger')
   if(p===2||p===7)check(stock>0&&(balance>=min)===(p===2),'threshold')
   if(p===6)check(stock===0,'material')
   if(p===5||p===8)check((output===2)===(p===8),'room')
   const due=p===2?[3,4]:p===7?[cost]:[]
   check(debits.length===due.length,'debitCount')
   for(const [j,d] of debits.entries()){
    shape(d,4)
    const [request,before,after,success]=d
    check(request===due[j]&&success===(balance>=request),'request')
    check(before===balance&&after===before-(success?request:0),'accounting')
    balance=after
   }
   check(balance===charge,'balance')
   if(p===2)stock--
   if(p===5)output+=2
   check(stock===input&&out===output,'inventory')
  }
  check([5,6,7,8,9].includes(phase),'terminal')
  check(name===({5:incoming?'charged':'success',6:'material',7:'power',8:'full',9:'cancel'})[phase],'outcome')
  if(phase===5)completed.push(id)
 }
 shape(totals,7)
 check(totals.slice(0,5).every(n=>n===0),'loss')
 check(totals[5]===operations.reduce((n,o)=>n+o[7].length,0)&&totals[6]===operations.length,'retention')
 const pinned=actual===sample&&external===sample
 return {level:pinned?'FIXTURE_ONLY':'CONTENT_ONLY',delivered:pinned?completed:[],execution:'NOT_VERIFIED'}
}
function legacy(dump,candidate){
 assert(['infinityexpansion','dynatech'].includes(candidate.addon))
 const gaps=(dump.failures??[]).map(f=>'failure:'+String(f))
 function walk(obj){
  if(!obj||typeof obj!=='object')return
  for(const [k,v] of Object.entries(obj)){
   if(['truncated','cycle','opaque'].includes(k))gaps.push(k)
   walk(v)
  }
 }
 walk(dump)
 const record=require('../scripts/verify-addon-processing-probe.cjs').verify(dump,candidate)
 return {record,gaps,level:'HOLD',execution:'NOT_VERIFIED'}
}
module.exports={verify,digest,legacy}



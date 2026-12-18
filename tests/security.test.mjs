import test from 'node:test'
import assert from 'node:assert/strict'
import { initialState, alarmAction } from '../src/simulation.ts'
import { poolRisk, guardZone, message, readRecords, updateRecords } from '../src/security.ts'

test('儿童越界按实际位置和成人距离判定，边界内有陪同不触发',()=>{
  const child = {x:-4,z:guardZone.south}
  assert.equal(poolRisk({...child,z:child.z+.01},[]),false)
  assert.equal(poolRisk(child,[]),true)
  assert.equal(poolRisk(child,[{x:-2,z:child.z}]),false)
  assert.equal(poolRisk(child,[{x:-1.99,z:child.z}]),true)
  assert.equal(poolRisk(child,[{x:0,z:0},child]),false)
  assert.equal(poolRisk({...child,x:guardZone.east+.01},[]),false)
})

test('同一报警保留触发地点和每一步处置时间，旧存档不会重新拉响',()=>{
  const s = initialState(), records = []
  s.assistPoint='oldbath'
  alarmAction(s,'trigger')
  const started = s.alarmAt, saved=structuredClone(s)
  updateRecords(records,s)
  updateRecords(records,s,started+500)
  assert.match(message(records[0]),/老人浴室/)
  alarmAction(s,'confirm')
  updateRecords(records,s,started+1000)
  updateRecords(records,s,started+1800)
  alarmAction(s,'clear')
  updateRecords(records,s,started+2000)
  assert.deepEqual(records,[{incident:'assistance',point:'oldbath',status:'cleared',at:started,confirmed:started+1000,ended:started+2000}])
  const restored = readRecords(JSON.stringify(records))
  updateRecords(restored,saved)
  assert.equal(saved.alert,'cleared')
  assert.deepEqual(restored,records)
})

test('重置和解除分开记录，最多保留最近 100 条，损坏记录不影响加载',()=>{
  const s = initialState(), records = []
  assert.deepEqual(readRecords('invalid'),[])
  assert.deepEqual(readRecords('[null,{"status":"pending","at":21,"incident":"constructor","point":"room4"}]'),[])
  for(let n=1;n<=105;n++){
    alarmAction(s,'trigger')
    s.alarmAt = n*100
    updateRecords(records,s)
    s.alert='ready'
    updateRecords(records,s,n*100+25)
  }
  assert.equal(records.length,100)
  assert.equal(records[0].at,10500)
  assert.equal(records.at(-1).at,600)
  assert.ok(records.every(r=>r.status==='reset' && !r.confirmed))
})

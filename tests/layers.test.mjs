import test from 'node:test'
import assert from 'node:assert/strict'
import { initialState, rooms, sunlight, weather } from '../src/simulation.ts'
import { activityPlayback, activityRoute, layerDefaults, scenario, roomField, roomStops, family, temperatureRange } from '../src/layerData.ts'
import { comfortStatus } from '../src/thermalAssumptions.ts'

function sample(id, layer, opts = {}, overrides = {}) {
  const { member = 'all', ...env } = opts
  const base = initialState()
  const state = { ...base, ...overrides, env: { ...base.env, ...env } }
  const settings = scenario(state, { ...layerDefaults(), member },
    sunlight(state.time).factor * weather[state.weather].factor)
  return roomField(rooms.find(r=>r.id===id),layer,settings).sample
}

test('南窗受光与时刻、天气联动，空调只影响对应房间', () => {
  const noon = sample('living','temperature')
  assert.ok(noon(-3.4,3.7)>noon(-3.4,1))
  for (const sky of [{weather:'rain'}, {time:6}, {weather:'overcast'}]) {
    assert.ok(noon(-3.4,3.7)>sample('living','temperature',{},sky)(-3.4,3.7))
  }
  assert.ok(noon(-1,1)>sample('living','temperature',{cooling:true})(-1,1))
  const primaryCool = sample('primary','temperature',{}, { ac:{...initialState().ac,primary:'cool'} })
  assert.ok(primaryCool(-4,-2)<sample('primary','temperature')(-4,-2))
})

test('淋浴、排风和窗边降雨影响湿度，结果不超过 100%', () => {
  const at = opts => sample('bath','humidity',opts)(2.32,-3.46)
  assert.ok(at({shower:true})>at({}))
  assert.ok(at({shower:true,vent:true})<at({shower:true}))
  assert.ok(sample('bath','humidity',{shower:true},{weather:'rain',rainfall:32})(2.32,-3.46)<=100)
  assert.ok(sample('living','humidity',{},{weather:'rain'})(-3.4,3.7)>sample('living','humidity')(-3.4,3.7))
  const old = opts => sample('oldbath','humidity',opts)(-4.1,-.7)
  assert.ok(old({showerOld:true})>old({}))
  assert.ok(old({showerOld:true,vent:true})<old({showerOld:true}))
  const both = sample('oldbath','humidity',{shower:true,showerOld:true})(-4.1,-.7)
  assert.equal(both, old({showerOld:true}))
})

test('厨房烹饪与烟雾影响浓度，油烟机与客厅净化降低相应读数', () => {
  const at = (opts, state) => sample('kitchen','particles',opts,state)(6.04,2.9)
  assert.ok(at({cooking:true})>at({}))
  assert.ok(at({cooking:true,hood:true})<at({cooking:true}))
  assert.ok(at({},{incident:'smoke',alert:'pending'})>at({},{incident:'smoke',alert:'confirmed'}))
  assert.ok(sample('living','particles',{purifier:true})(-3.7,2.3)<sample('living','particles')(-3.7,2.3))
})

test('模拟基准不会跟随当前设备和天气变化', () => {
  const s=initialState(), options=layerDefaults()
  const old=scenario(s,options,1)
  s.weather='rain'
  s.env.cooling = true
  assert.equal(old.cooling,false)
  assert.equal(old.sky,'sunny')
  assert.equal(old.rain,0)
})

test('活动分组与停留总数一致，空房间不生成热斑', () => {
  for (const room of rooms) {
    const all = roomStops(room.id,'all')
    assert.equal(all.length,Object.keys(family).reduce((n,member)=>n+roomStops(room.id,member).length,0))
  }
  assert.equal(roomStops('living','all').reduce((t,p)=>t+p.seconds,0),404)
  assert.equal(sample('kitchen','activity',{member:'child'})(-1,-4.5),0)
  assert.ok(sample('living','activity',{member:'adult'})(-.688,3.614)>65)
})

test('房间累计时长按成员相加，局部热度不受时间和天气影响', () => {
  for (const [member, expected] of Object.entries({all:977, senior:254, adult:449, child:274})) {
    const settings = scenario(initialState(), {...layerDefaults(), member}, 1)
    const total = rooms.reduce((sum, room) => sum + roomField(room,'activity',settings).total, 0)
    assert.equal(total, expected)
  }
  const at = (opts, state) => sample('living','activity',opts,state)(-2.55,2.55)
  assert.equal(at({}), at({}, {time:6, weather:'rain', paused:true}))
  const combined = Object.keys(family).reduce((sum, member) => sum + at({member}), 0)
  assert.ok(Math.abs(combined - at({})) < 1e-9)
})

test('开窗会把室外空气混入客厅和厨房，并影响邻近空间', () => {
  const at = (room, layer, overrides = {}) => sample(room, layer, {}, {outdoorTemp:32,...overrides})(room === 'living' ? -3 : room === 'kitchen' ? 4.8 : 2.6, 2.1)
  const closed = { windowOpen: false, kitchenWindowOpen: false }
  const temperature = at('living', 'temperature', closed)
  assert.ok(at('living', 'temperature', { windowOpen: true }) > temperature)
  assert.ok(at('living', 'humidity', { windowOpen: true }) < at('living', 'humidity', closed))
  assert.ok(at('living', 'particles', { windowOpen: true }) < at('living', 'particles', closed))
  assert.ok(at('kitchen', 'humidity', { kitchenWindowOpen: true }) < at('kitchen', 'humidity', closed))
  assert.ok(at('dining', 'temperature', { kitchenWindowOpen: true }) > at('dining', 'temperature', closed))
})

test('餐厅空调的制冷优先落在餐厅北段', () => {
  const s = initialState()
  s.ac.dining = 'cool'
  const at = (z) => sample('dining','temperature',{},s)(-.6,z)
  assert.ok(at(-3.0) < at(.2))
})

test('温度范围来自参数敏感性，并区分为舒适/临界/偏冷/偏热', () => {
  const state = initialState()
  const settings = scenario(state, { ...layerDefaults(), member: 'all' },
    sunlight(state.time).factor * weather[state.weather].factor)
  const room = rooms.find(room => room.id === 'living')
  const [low, high] = temperatureRange(room, settings)
  assert.ok(Number.isFinite(low) && Number.isFinite(high) && low < high)
  assert.equal(comfortStatus([18, 26]), 'comfortable')
  assert.equal(comfortStatus([17, 25]), 'edge')
  assert.equal(comfortStatus([15, 17]), 'cold')
  assert.equal(comfortStatus([27, 29]), 'hot')
})

test('客餐厅和厨房共享开放空间温度基准，餐厅空调会降低客厅温度', () => {
  const base = initialState()
  const at = (id, state) => {
    const p = rooms.find(room => room.id === id).position
    return sample(id,'temperature',{},state)(p[0],p[1])
  }
  const living = at('living',base), dining = at('dining',base), kitchen = at('kitchen',base)
  assert.ok(Math.abs(living - dining) < .05)
  assert.ok(Math.abs(kitchen - dining) < .5)
  const off = initialState(); off.outdoorTemp = 32
  const cooled = initialState(); cooled.outdoorTemp = 32; cooled.ac.dining = 'cool'
  assert.ok(at('living',cooled) < at('living',off) - .5)
})

test('各成员路线与房间停留记录一致，轨迹点均落在对应房间内', () => {
  for (const member of Object.keys(family)) {
    const stops = activityRoute(member)
    assert.ok(stops.length >= 3)
    for (const { x, z, room } of stops) {
      const target = rooms.find(({ id }) => id === room)
      assert.ok(target, `${member} 轨迹点 (${x},${z}) 未匹配房间`)
      const [x0, z0, x1, z1] = target.bounds
      assert.ok(x >= x0 && x <= x1 && z >= z0 && z <= z1, `${member} 轨迹点 (${x},${z}) 在 ${room} 外`)
    }
    const recorded = rooms.reduce((n, room) => n + roomStops(room.id, member).length, 0)
    assert.equal(stops.length, recorded)
  }
})

test('活动路线按成员保留停留时长，回放从首站出发并循环', () => {
  for (const [member, expected] of Object.entries({ senior: 254, adult: 449, child: 274 })) {
    const route = activityRoute(member)
    assert.ok(route.length > 1)
    assert.equal(route.reduce((sum, stop) => sum + stop.seconds, 0), expected)
    assert.ok(route.every(stop => stop.room))
    const playback = activityPlayback(route)
    assert.equal(playback.totalDwell, expected)
    assert.ok(playback.legs.some(leg => leg.kind === 'move'))
    assert.ok(playback.loop > playback.total)
    const start = playback.sample(0)
    assert.equal(start.index, 0)
    assert.equal(start.x, route[0].x)
    assert.equal(start.z, route[0].z)
    assert.equal(start.room, route[0].room)
    assert.equal(start.moving, false)
    const looped = playback.sample(playback.loop)
    assert.ok(Math.abs(looped.x - route[0].x) < 1e-9)
    assert.ok(Math.abs(looped.z - route[0].z) < 1e-9)
    for (const at of [0, playback.total * .4, playback.loop * .99, playback.loop + 1.25]) {
      const sample = playback.sample(at)
      assert.ok(Number.isFinite(sample.x) && Number.isFinite(sample.z))
      assert.ok(sample.progress >= 0 && sample.progress < 1)
    }
  }
})

test('活动路线覆盖各成员指定的房间', () => {
  const expected = {
    senior: ['hall', 'living', 'dining', 'room4', 'oldbath'],
    adult: ['hall', 'living', 'dining', 'kitchen', 'bath', 'primary'],
    child: ['hall', 'service', 'dining', 'living', 'study', 'room7'],
  }
  for (const [member, roomsExpected] of Object.entries(expected)) {
    const covered = new Set(activityRoute(member).map(stop => stop.room))
    for (const room of roomsExpected) assert.ok(covered.has(room), `${member} 未覆盖 ${room}`)
  }
})

import * as THREE from 'three'
import { layers, rooms, standardSource, sunlight, weather, type State } from './simulation'
import { activityPlayback, activityRoute, family, layerDefaults, palettes, roomField, scenario, temperatureRange,
  type Member, type Metric, type Scenario, type Room } from './layerData'

const floorVertex = `
  varying vec2 st;
  varying vec4 clip;
  void main() {
    st = vec2(uv.x, 1.0-uv.y);
    clip = projectionMatrix * modelViewMatrix * vec4(position,1.);
    gl_Position = clip;
  }`
const floorFragment = `
  varying vec2 st;
  varying vec4 clip;
  uniform sampler2D samples;
  uniform vec3 ramp[5];
  uniform float alpha, split, intervals, emphasis;
  uniform bool activity;
  void main() {
    vec2 values = texture2D(samples,st).rg;
    float t = clip.x/clip.w*.5+.5 < split ? values.g : values.r;
    float f = min(t*4.,3.999);
    int k = int(f);
    vec3 color = mix(ramp[k],ramp[k+1],fract(f));
    float opacity = alpha * (activity ? smoothstep(.002,.17,t) : 1.);
    if (intervals > 0.) {
      float u = t*intervals;
      float line = abs(fract(u+.5)-.5);
      float width = fwidth(u);
      if (width > .0001 && t < .998 && t > .002)
        color = mix(color,vec3(1.),.7*(1.-smoothstep(0.,width*1.05,line)));
    }
    vec2 border = min(st,1.-st)/max(fwidth(st),vec2(.0001));
    float edge = 1.-smoothstep(0.,1.5+emphasis*1.8,min(border.x,border.y));
    if (!activity || emphasis > 0.) {
      color = mix(color,vec3(1.),edge*.88);
      opacity = max(opacity,edge*alpha);
    }
    gl_FragColor = vec4(color,opacity);
  }`

function roomSurface(room: Room) {
  const [x,z,r,b] = room.bounds
  const width = Math.ceil((r-x)*25), height = Math.ceil((b-z)*25)
  const pixels = new Uint16Array(width*height*2)
  const samples = new THREE.DataTexture(pixels,width,height,THREE.RGFormat,THREE.HalfFloatType)
  samples.magFilter = samples.minFilter = THREE.LinearFilter
  const uniforms = {
    samples: {value: samples}, alpha:{value:1}, split:{value:0}, intervals:{value:0}, emphasis:{value:0},
    activity:{value:false}, ramp:{value: Array.from({length:5},()=> new THREE.Color())},
  }
  const material = new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, toneMapped:false, vertexShader:floorVertex, fragmentShader:floorFragment,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r-x,b-z),material)
  mesh.rotation.x = -Math.PI/2
  mesh.position.set((x+r)/2,.171,(z+b)/2)
  mesh.renderOrder = 5
  function fill(layer:Metric, current:Scenario, previous?:Scenario) {
    const {min,max} = layers[layer]
    const field = roomField(room,layer,current)
    const reference = previous && roomField(room,layer,previous)
    const normalize = (v:number) => THREE.DataUtils.toHalfFloat(THREE.MathUtils.clamp((v-min)/(max-min),0,1))
    let sum = 0, oldSum = 0, peak = 0
    for (let j=0; j<height; j++) {
      const pz = z+(j+.5)/height*(b-z)
      for (let i=0; i<width; i++) {
        const px = x+(i+.5)/width*(r-x)
        const v = field.sample(px,pz)
        const old = reference?.sample(px,pz) ?? v
        const index = (j*width+i)*2
        pixels[index] = normalize(v)
        pixels[index+1] = normalize(old)
        sum += v
        oldSum += old
        peak = Math.max(peak,v)
      }
    }
    samples.needsUpdate = true
    // Shader and CSS legend both interpolate display-space sRGB stops.
    palettes[layer].forEach((c,i)=>uniforms.ramp.value[i].set(c).convertLinearToSRGB())
    const value = layer==='activity' ? field.total : sum/(width*height)
    const previousValue = oldSum/(width*height)
    const temperature = layer==='temperature' ? temperatureRange(room, current) : undefined
    if (temperature) {
      temperature[0] = Math.min(temperature[0], value)
      temperature[1] = Math.max(temperature[1], value)
    }
    const previousTemperature = layer==='temperature' && previous ? temperatureRange(room, previous) : undefined
    if (previousTemperature) {
      previousTemperature[0] = Math.min(previousTemperature[0], previousValue)
      previousTemperature[1] = Math.max(previousTemperature[1], previousValue)
    }
    return { value, previous: previousValue, peak, field, reference, temperatureRange: temperature, previousRange: previousTemperature }
  }
  return {room,mesh,uniforms,fill}
}

// A single point buffer draws either suspended PM or the soft shower plume.
function airborne() {
  const geometry = new THREE.BufferGeometry()
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false,
    uniforms: { clock:{value:0}, mist:{value:false}, opacity:{value:1}, scale:{value:1} },
    vertexShader:`
      attribute vec4 meta;
      uniform float clock,scale;
      uniform bool mist;
      varying float strength,fade;
      void main() {
        vec3 p = position;
        float t = fract(meta.x + clock*(mist ? .14 : .065+meta.x*.04));
        fade = smoothstep(0.,.15,t) * (1.-smoothstep(.7,1.,t));
        p.y += t * (mist ? 1.52 : 1.05);
        p.xz += vec2(sin(clock*.8+meta.x*32.), cos(clock*.72+meta.x*19.)) * (mist?.085:.08);
        if(meta.z > .5) p = mix(p, vec3(-2.2,2.28,-5.2), t*t);
        if(meta.w > .5) p = mix(p, vec3(-2.2,.95,3.1), t*t);
        vec4 view = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*view;
        strength = meta.y;
        float size = mist ? 22.+meta.x*15. : 2.3+strength*2.;
        bool ortho = projectionMatrix[3][3] > .5;
        float zoom = ortho ? clamp(7.*projectionMatrix[1][1],.55,2.) : clamp(22./max(1.,gl_Position.w),.9,mist ? 4. : 2.);
        gl_PointSize = size*scale*zoom;
      }`,
    fragmentShader:`
      uniform bool mist;
      uniform float opacity;
      varying float strength,fade;
      void main(){
        float d = length(gl_PointCoord-.5)*2.;
        if(d>1.) discard;
        vec3 c = mist ? vec3(.86,.98,1.) : mix(vec3(.06,.24,.24),vec3(.38,.08,.27),strength);
        float a = mist ? .052*pow(1.-d,1.6) : .96*(1.-smoothstep(.5,1.,d));
        gl_FragColor=vec4(c,a*fade*opacity);
      }`,
  })
  const points = new THREE.Points(geometry,material)
  points.frustumCulled = false
  points.renderOrder = 7
  const xyz = new THREE.Float32BufferAttribute(new Float32Array(3*1600),3)
  const meta = new THREE.Float32BufferAttribute(new Float32Array(4*1600),4)
  geometry.setAttribute('position',xyz)
  geometry.setAttribute('meta',meta)
  function populate(layer:Metric, data:Map<string,Reading>, s:Scenario) {
    const mist = layer === 'humidity'
    material.uniforms.mist.value = mist
    let count = 0, seed = 41
    const rand = () => ((seed = (seed*16807)%2147483647)/2147483647)
    for (const {id,bounds:[x,z,r,b]} of rooms) {
      if (mist && id!=='bath') continue
      const field = data.get(id)!.field
      const n = mist ? 185 : Math.ceil((r-x)*(b-z)*16)
      for (let i=0;i<n;i++) {
        const px = mist ? 5.20+(rand()-.5)*.58 : x+.09+rand()*(r-x-.18)
        const pz = mist ? .10+(rand()-.5)*.52 : z+.09+rand()*(b-z-.18)
        const v = field.sample(px,pz)
        const weight = mist ? (v-60)/40 : v/48
        const phase = rand(), y = rand()
        if (rand() > weight) continue
        xyz.setXYZ(count,px,mist ? .42 : .4+y*.88,pz)
        meta.setXYZW(count,phase,Math.min(1,weight),+(s.hood && id==='kitchen'),+(s.purifier && id==='living'))
        count++
      }
    }
    geometry.setDrawRange(0,count)
    xyz.needsUpdate = meta.needsUpdate = true
  }
  return {points,material,populate}
}

class ActivityRoute {
  readonly group = new THREE.Group()
  readonly member: Member
  private readonly playback: ReturnType<typeof activityPlayback>
  private readonly marker = new THREE.Mesh(
    new THREE.SphereGeometry(.075, 14, 10),
    new THREE.MeshBasicMaterial({ color: '#fff7d6', toneMapped: false }),
  )
  private readonly halo = new THREE.Mesh(
    new THREE.RingGeometry(.11, .16, 28),
    new THREE.MeshBasicMaterial({ color: '#4b2a16', transparent: true, opacity: .72, toneMapped: false }),
  )
  private readonly materials: THREE.Material[] = []

  constructor(member: Member) {
    this.member = member
    const route = activityRoute(member)
    this.playback = activityPlayback(route)
    this.group.visible = false
    const ink = new THREE.MeshBasicMaterial({ color: '#61351a', transparent: true, opacity: .88, depthWrite: false, toneMapped: false })
    const stop = new THREE.MeshBasicMaterial({ color: '#ffedb2', transparent: true, opacity: .86, depthWrite: false, toneMapped: false })
    this.materials.push(ink, stop, this.marker.material as THREE.Material, this.halo.material as THREE.Material)
    const path = new THREE.CurvePath<THREE.Vector3>()
    for (let i = 1; i < route.length; i++) {
      path.add(new THREE.LineCurve3(new THREE.Vector3(route[i-1].x, .228, route[i-1].z),
        new THREE.Vector3(route[i].x, .228, route[i].z)))
    }
    if (path.curves.length) {
      const line = new THREE.Mesh(new THREE.TubeGeometry(path, 96, .022, 5, false), ink)
      line.renderOrder = 8
      this.group.add(line)
    }
    for (const point of route) {
      const radius = .055 + Math.sqrt(point.seconds) * .012
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius * .62, radius, 24), stop)
      ring.rotation.x = -Math.PI / 2
      ring.position.set(point.x, .23, point.z)
      ring.renderOrder = 9
      this.group.add(ring)
    }
    this.halo.rotation.x = -Math.PI / 2
    this.halo.position.y = .229
    this.halo.renderOrder = 9
    this.marker.renderOrder = 10
    this.group.add(this.halo, this.marker)
  }

  update(seconds: number) {
    if (!this.group.visible) return
    const sample = this.playback.sample(seconds)
    this.marker.position.set(sample.x, .31, sample.z)
    this.halo.position.set(sample.x, .229, sample.z)
  }

  sample(at: number) {
    return this.playback.sample(at)
  }

  get loop() {
    return this.playback.loop
  }

  setDepthTest(enabled: boolean) {
    for (const material of this.materials) material.depthTest = enabled
  }
}

type Reading = ReturnType<ReturnType<typeof roomSurface>['fill']>
export class LayerScene {
  readonly group = new THREE.Group()
  readonly options = layerDefaults()
  readonly readings = new Map<string,Reading>()
  private readonly surfaces = rooms.map(roomSurface)
  private readonly air = airborne()
  // 最近 512 个轨迹点预分配，切换数据源时重写缓冲区。
  private route=new THREE.Line(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(512*3),3)),
    new THREE.LineBasicMaterial({color:0x144947,depthTest:false,transparent:true,opacity:.88}))
  private readonly routes = new Map<Member, ActivityRoute>()
  private activeRoute?: ActivityRoute
  private clock = 0
  private activityTime = 0
  private activitySpeed = 16
  private activityPaused = false
  private key = ''
  private reference?: Scenario
  private lastLayer = 'none'

  constructor() {
    this.route.frustumCulled=false
    this.route.renderOrder=8
    this.group.add(this.route) // 与原有图层同步隐藏。
    this.group.visible = false
    this.group.add(...this.surfaces.map(m=>m.mesh),this.air.points)
    for (const member of Object.keys(family) as Member[]) {
      const route = new ActivityRoute(member)
      this.routes.set(member, route)
      this.group.add(route.group)
    }
  }

  get activityPlaying() {
    return Boolean(this.activeRoute)
  }

  get activityStatus() {
    if (!this.activeRoute) return undefined
    const at = this.activityTime % this.activeRoute.loop
    const sample = this.activeRoute.sample(at)
    return { member: this.activeRoute.member, progress: at / this.activeRoute.loop,
      room: sample.room, seconds: sample.seconds, moving: sample.moving,
      paused: this.activityPaused, speed: this.activitySpeed }
  }

  get activitySpeedValue() {
    return this.activitySpeed
  }

  startActivityRoute(member: Member) {
    this.stopActivityRoute()
    const route = this.routes.get(member)
    if (!route) return
    this.activeRoute = route
    this.activityTime = 0
    this.activityPaused = false
    route.group.visible = true
    route.setDepthTest(false)
    route.update(0)
  }

  stopActivityRoute() {
    if (this.activeRoute) this.activeRoute.group.visible = false
    this.activeRoute = undefined
  }

  toggleActivityPause() {
    if (this.activeRoute) this.activityPaused = !this.activityPaused
  }

  setActivitySpeed(speed: number) {
    this.activitySpeed = speed === 8 || speed === 32 ? speed : 16
  }

  apply(s:State, overhead:boolean, pixelRatio:number) {
    const o = this.options, layer = s.layer
    if (this.lastLayer !== layer) {
      this.lastLayer = layer
      this.stopActivityRoute()
      this.reference = undefined
      o.comparing = false
      o.focus = ''
      this.key = ''
    }
    if (layer === 'activity' && o.member !== 'all' && this.activeRoute !== this.routes.get(o.member)) {
      this.stopActivityRoute()
    }
    if (layer !== 'activity' || o.member === 'all') this.stopActivityRoute()
    this.activeRoute?.setDepthTest(!overhead)
    this.group.visible = layer !== 'none' && layer !== 'sunlight' && layer !== 'airflow'
    if (layer === 'none' || layer === 'sunlight' || layer === 'airflow') return
    const source = s.mode === 'comfort' ? s : standardSource(s)
    const current = scenario(source,o,sunlight(source.time).factor * weather[source.weather].factor)
    if (!o.comparing) this.reference = undefined
    else this.reference ??= current
    const key = JSON.stringify([current,this.reference])
    const activity = layer === 'activity'
    const trail=activity?current.activity?.trail:undefined
    this.route.visible=!!trail?.length
    if(!this.route.visible)this.route.geometry.setDrawRange(0,0) // 清除上个来源留下的可绘制顶点。
    else if(trail&&key!==this.key){
      const pos=this.route.geometry.getAttribute('position') // 获取共享顶点缓冲区。
      for(const [i,p] of trail.entries())pos.setXYZ(i,p.x,.26,p.z) // 用序号和世界位置写入路径点。
      pos.needsUpdate=true
      this.route.geometry.setDrawRange(0,trail.length) // 仅绘制有效段。
    }
    for (const surface of this.surfaces) {
      const {room,mesh,uniforms} = surface
      if (key !== this.key) this.readings.set(room.id,surface.fill(layer,current,this.reference))
      mesh.material.depthTest = !overhead
      uniforms.activity.value = activity
      uniforms.emphasis.value = +(room.id === o.focus)
      uniforms.alpha.value = o.opacity/100 * (o.focus && room.id!==o.focus ? .42 : 1)
      uniforms.split.value = o.comparing ? o.split/100 : 0
      uniforms.intervals.value = o.contours && !activity ? (layer==='temperature'?12:layer==='humidity'?10:8) : 0
    }
    const airborneLayer = layer==='particles' || layer==='humidity'
    this.air.points.visible = airborneLayer && o.motion && !o.comparing
    if (airborneLayer && key !== this.key) this.air.populate(layer,this.readings,current)
    this.air.material.depthTest = !overhead
    this.air.material.uniforms.opacity.value = o.opacity/80
    this.air.material.uniforms.scale.value = pixelRatio
    this.key = key
  }

  setSplit(percent:number) {
    for (const {uniforms} of this.surfaces) uniforms.split.value = percent/100
  }

  render(seconds:number) {
    const delta = Math.max(0, seconds - this.clock)
    this.clock = seconds
    if (this.group.visible && this.air.points.visible) this.air.material.uniforms.clock.value = seconds
    if (this.group.visible && this.activeRoute) {
      if (!this.activityPaused) this.activityTime += delta * this.activitySpeed / 16
      this.activeRoute.update(this.activityTime)
    }
  }
}

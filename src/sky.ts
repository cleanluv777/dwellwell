import * as THREE from 'three'
import type { Weather } from './simulation'

type Palette = {
  top: string; horizon: string; ground: string; cloud: string; shade: string
  coverage: number; opacity: number; sun: number
}

export const skyPalettes: Record<Weather, Palette> = {
  sunny: { top: '#2f8cd4', horizon: '#dceef3', ground: '#c8d2c7', cloud: '#fff9ee', shade: '#aebec8',
    coverage: .30, opacity: .9, sun: 1 },
  cloudy: { top: '#7da7bb', horizon: '#dae6e3', ground: '#c1cac1', cloud: '#f0f1e8', shade: '#a5b3b6',
    coverage: .55, opacity: .94, sun: .42 },
  overcast: { top: '#8b9ca4', horizon: '#cfd8d5', ground: '#b4bdb7', cloud: '#d8ddda', shade: '#899497',
    coverage: .9, opacity: 1, sun: 0 },
  rain: { top: '#596c73', horizon: '#a6b2b1', ground: '#8e9a96', cloud: '#c1c9c7', shade: '#6d787a',
    coverage: 1, opacity: 1, sun: 0 },
}

const vertexShader = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

const fragmentShader = `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uCloud;
  uniform vec3 uShade;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform float uCoverage;
  uniform float uCloudOpacity;
  uniform float uSunStrength;
  uniform float uTime;
  varying vec3 vDirection;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float value = 0.0, amplitude = .5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      amplitude *= .5;
    }
    return value;
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float up = clamp(dir.y, 0.0, 1.0);
    vec3 color = mix(uHorizon, uTop, pow(smoothstep(0.0, .38, up), .65));
    color = mix(color, uGround, smoothstep(0.0, 1.0, clamp(-dir.y / .17, 0.0, 1.0)));

    float sun = max(dot(dir, normalize(uSunDirection)), 0.0);
    color += uSunColor * (pow(sun, 900.0) * 2.1 + pow(sun, 12.0) * .11) * uSunStrength;

    vec2 uv = dir.xz / (max(dir.y, .02) + .27);
    float drift = uTime * .0035;
    float broad = fbm(uv * .62 + vec2(drift, drift * .38));
    float fine = fbm(uv * 1.7 - vec2(drift * .62, 0.0));
    float threshold = .52 - uCoverage * .2;
    float clouds = smoothstep(threshold, threshold + .22, broad * .74 + fine * .26);
    float fade = smoothstep(.0, .05, dir.y) * (1.0 - smoothstep(.76, 1.0, dir.y));
    clouds *= fade * uCloudOpacity;

    vec3 cloudColor = mix(uShade, uCloud, smoothstep(.28, .82, fine));
    color = mix(color, cloudColor, clouds);
    color = mix(color, uHorizon, .20 * (1.0 - smoothstep(.0, .17, abs(dir.y))));
    gl_FragColor = vec4(color, 1.0);
  }`

export class SkyDome {
  readonly mesh: THREE.Mesh
  private readonly material: THREE.ShaderMaterial
  private readonly sun = new THREE.Vector3(0, 1, 0)

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, side: THREE.BackSide, depthTest: false, depthWrite: false,
      toneMapped: false, uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
        uShade: { value: new THREE.Color() }, uSunColor: { value: new THREE.Color('#fff3d6') },
        uSunDirection: { value: new THREE.Vector3(0, 1, 0) }, uCoverage: { value: .23 },
        uCloudOpacity: { value: .86 }, uSunStrength: { value: 1 }, uTime: { value: 0 },
      },
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(78, 48, 32), this.material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1000
  }

  update(weather: Weather, sunDirection: THREE.Vector3, daylight: number, seconds: number, sunColor?: THREE.Color) {
    const palette = skyPalettes[weather]
    const exposure = .62 + .38 * daylight
    const u = this.material.uniforms
    ;(u.uTop.value as THREE.Color).set(palette.top).multiplyScalar(exposure)
    ;(u.uHorizon.value as THREE.Color).set(palette.horizon).multiplyScalar(exposure)
    ;(u.uGround.value as THREE.Color).set(palette.ground).multiplyScalar(exposure)
    ;(u.uCloud.value as THREE.Color).set(palette.cloud).multiplyScalar(exposure)
    ;(u.uShade.value as THREE.Color).set(palette.shade).multiplyScalar(exposure)
    u.uCoverage.value = palette.coverage
    u.uCloudOpacity.value = palette.opacity
    u.uSunStrength.value = palette.sun * daylight
    ;(u.uSunDirection.value as THREE.Vector3).copy(this.sun.copy(sunDirection).normalize())
    if (sunColor) (u.uSunColor.value as THREE.Color).copy(sunColor)
    u.uTime.value = seconds
  }

  follow(camera: THREE.Camera) {
    this.mesh.position.copy(camera.position)
  }
}

import * as THREE from 'three'

type SurfaceName = 'floor' | 'wood' | 'linen' | 'grass' | 'paving' | 'roof' | 'tile'
type SurfaceTextures = { color: THREE.Texture; normal: THREE.Texture; roughness: THREE.Texture }
export type SurfaceLibrary = Record<SurfaceName, SurfaceTextures>

type SurfaceSpec = {
  surface: SurfaceName
  /** Match the texture to a world-space ground grid instead of per-face UVs. */
  tile?: number
  normal?: number
  tint?: string
}

const NAMES: SurfaceName[] = ['floor', 'wood', 'linen', 'grass', 'paving', 'roof', 'tile']
const MODEL_MATERIALS: Record<string, SurfaceSpec> = {
  floor: { surface: 'floor', tile: 2.3, normal: .85 },
  wood: { surface: 'wood', normal: .72 },
  linen: { surface: 'linen', normal: .55 },
  grass: { surface: 'grass', tile: 4.4, normal: .72 },
  slab: { surface: 'paving', tile: 2.35, normal: .82 },
  tile: { surface: 'tile', tile: 2.25, normal: .7 },
  roof_tile: { surface: 'roof', tile: 2.1, normal: .48 },
}

export async function loadSurfaceTextures(maxAnisotropy: number): Promise<SurfaceLibrary> {
  const loader = new THREE.TextureLoader()
  const root = import.meta.env.BASE_URL + 'textures/'
  const entries = await Promise.all(NAMES.map(async name => {
    const [color, normal, roughness] = await Promise.all([
      loader.loadAsync(root + name + '_color.jpg'),
      loader.loadAsync(root + name + '_normal.jpg'),
      loader.loadAsync(root + name + '_rough.jpg'),
    ])
    color.colorSpace = THREE.SRGBColorSpace
    for (const texture of [color, normal, roughness]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping
      texture.flipY = false
      texture.anisotropy = Math.min(8, maxAnisotropy)
      texture.needsUpdate = true
    }
    return [name, { color, normal, roughness }] as const
  }))
  return Object.fromEntries(entries) as SurfaceLibrary
}

function planarUV(mesh: THREE.Mesh, tile: number) {
  const geometry = mesh.geometry.clone()
  const position = geometry.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) / tile
    uv[i * 2 + 1] = position.getZ(i) / tile
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  mesh.geometry = geometry
}

function applySurface(material: THREE.MeshStandardMaterial, spec: SurfaceSpec, surfaces: SurfaceLibrary) {
  const set = surfaces[spec.surface]
  material.map = set.color
  material.normalMap = set.normal
  material.roughnessMap = set.roughness
  material.normalScale.setScalar(spec.normal ?? 1)
  material.color.set(spec.tint ?? '#ffffff')
  material.roughness = 1
  material.needsUpdate = true
}

export function applyModelTextures(model: THREE.Object3D, surfaces: SurfaceLibrary) {
  const handled = new Set<THREE.Material>()
  model.traverse(object => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue
      const spec = MODEL_MATERIALS[material.name]
      if (!spec) continue
      if (spec.tile) planarUV(mesh, spec.tile)
      if (!handled.has(material)) {
        applySurface(material, spec, surfaces)
        handled.add(material)
      }
    }
  })
}

export function applyGroundTexture(material: THREE.MeshStandardMaterial, surfaces: SurfaceLibrary) {
  applySurface(material, { surface: 'grass', normal: .64 }, surfaces)
}

export function groundGeometry() {
  const geometry = new THREE.PlaneGeometry(220, 220)
  const position = geometry.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) / 4.4
    uv[i * 2 + 1] = position.getY(i) / 4.4
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

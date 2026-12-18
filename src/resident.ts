import * as THREE from 'three'

// Coordinates in metres, relative to the soles. Blender exports the posed
// parts about a common origin, with the fingertip 600 mm in front of it.
export class Resident extends THREE.Group {
  private shoulder = new THREE.Group()
  private elbow = new THREE.Group()
  private neck = new THREE.Group()
  private progress = 0

  constructor(model: THREE.Group, button: THREE.Object3D) {
    super()
    const bounds = new THREE.Box3().setFromObject(model)
    const height = bounds.max.y - bounds.min.y
    if (!Number.isFinite(height) || height <= 0) throw new Error('无法读取住户模型')
    model.scale.multiplyScalar(1.67 / height)
    model.position.y = -bounds.min.y * 1.67 / height

    // FBXLoader treats Blender's linear diffuse colours as sRGB. Undo the
    // second transfer once per shared material, preserving the source palette.
    const palette = new Set<THREE.MeshPhongMaterial>()
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return
      for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
        if (mat instanceof THREE.MeshPhongMaterial) palette.add(mat)
      }
      node.castShadow = node.receiveShadow = true
    })
    for (const mat of palette) {
      mat.color.convertLinearToSRGB()
      mat.specular.setScalar(.025)
      mat.shininess = 10
      mat.flatShading = true
    }

    this.add(model, this.shoulder, this.neck)
    this.shoulder.position.set(-.190, 1.30, .040)
    this.shoulder.add(this.elbow)
    this.elbow.position.set(-.028, -.28, .125)
    this.neck.position.set(0, 1.415, .066)
    const bind = (pivot: THREE.Group, name: string) => {
      const part = model.getObjectByName(name)
      if (!part) throw new Error('住户模型缺少节点 ' + name)
      pivot.attach(part)
    }
    bind(this.shoulder, 'RightSleeve')
    bind(this.elbow, 'RightForearm')
    bind(this.neck, 'ResidentHead')

    const plate = new THREE.Box3().setFromObject(button)
    const center = plate.getCenter(new THREE.Vector3())
    const size = plate.getSize(new THREE.Vector3())
    if (size.x <= size.z) {
      // West/east wall plate: stand in front of the +X face.
      this.rotation.y = -Math.PI / 2 - .15
      const tip = new THREE.Vector3(-.16, 1.039, .60).applyQuaternion(this.quaternion)
      this.position.set(plate.max.x - tip.x, .161, center.z - tip.z)
    } else {
      // North/south wall plate: stand in front of the +Z face.
      this.rotation.y = Math.PI - .15
      const tip = new THREE.Vector3(-.16, 1.039, .60).applyQuaternion(this.quaternion)
      this.position.set(center.x - tip.x, .161, plate.max.z - tip.z)
    }
    this.updatePose(false, 0, 0)
  }

  updatePose(calling: boolean, dt: number, seconds: number) {
    // Keep both feet planted. Raise the forearm first, then extend the shoulder.
    this.progress = THREE.MathUtils.clamp(this.progress + dt * (calling ? 1.05 : -1.25), 0, 1)
    const lift = THREE.MathUtils.smoothstep(this.progress, 0, .88)
    const reach = THREE.MathUtils.smoothstep(this.progress, .12, 1)
    this.shoulder.rotation.x = .33 * (1 - reach)
    this.elbow.rotation.x = .97 * (1 - lift)
    this.neck.rotation.x = .055 + .30 * lift + .012 * Math.sin(seconds * 1.9)
    this.neck.rotation.y = -.08 - .10 * reach
    this.neck.position.y = 1.415 + .0015 * Math.sin(seconds * 1.9)
  }
}

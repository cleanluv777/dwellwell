import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, AnimationMixer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

test('成年住户 · 米制、方向、挂点、材质、权重和动画实采样', async () => {
  const bytes = await readFile('public/models/adult.glb') // 按运行路径读取二进制文件。
  const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.length),'') // 截取有效字节，按无外部依赖解析。
  const node = name => scene.getObjectByName(name) // 按导出名称查节点。
  let tris = 0, bones = 0
  scene.traverse(n => { // 遍历节点并检查每个原语。
    if (n.isBone) bones++
    if (!n.isMesh) return
    assert.ok(n.isSkinnedMesh && n.material.roughness > .6) // 检查蒙皮和粗糙度。
    tris += n.geometry.index.count / 3
    const w = n.geometry.attributes.skinWeight
    for(let i=0;i<w.count;i++) {
      // 按序号读取四个关节的权重，检查归一化误差。
      assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-5)
    }
  })
  scene.updateMatrixWorld(true) // 强制更新所有关节矩阵。
  const bounds = new Box3().setFromObject(scene,true) // 用实际变形顶点计算精确包围盒。
  console.log({tris,bones,bounds,clips:animations.length}) // 输出实测资产规格。
  assert.ok(tris>=8000 && tris<=20000 && bones>=30 && bones<=45) // 核对三角形与骨数预算。
  assert.ok(Math.abs(bounds.min.y)<.002 && Math.abs(bounds.max.y-1.72)<.02) // 检查脚底与头顶误差。
  for(const name of ['Daily','Night','Swimwear','LeftGrip','RightGrip','LeftSole','RightSole','Gaze']) assert.ok(node(name)) // 必需节点。
  assert.ok(node('Gaze').matrixWorld.elements[14]>.09) // 验证面向正 Z。
  const mixer = new AnimationMixer(scene) // 以导出的完整模型为根。
  for (const clip of animations) {
    assert.ok(clip.duration>.5 && clip.validate(),clip.name) // 检查轨道时序与时长。
    const action=mixer.clipAction(clip).play() // 创建并播放选定片段。
    mixer.update(clip.duration*.25) // 实际推进四分之一周期。
    assert.ok(Number.isFinite(node('Head').quaternion.w)) // 检验旋转有效。
    action.stop() // 还原初始姿态。
  }
})

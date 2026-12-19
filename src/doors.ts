import { Box3, Group, Mesh, Object3D, Vector3 } from 'three'

// glTF 把同材质的窗玻璃、门把手合并了。仅拆分整块构件的索引，保留原位置和材质。
function extract(mesh:Mesh,test:(x:number,y:number,z:number)=>boolean){
  const source=mesh.geometry,attr=source.getAttribute('position')
  const take:number[]=[],keep:number[]=[]
  for(let i=0;i<(source.index?.count??attr.count);i+=3){
    const a=source.index?.getX(i)??i
    const list=test(attr.getX(a),attr.getY(a),attr.getZ(a))?take:keep
    list.push(a,source.index?.getX(i+1)??i+1,source.index?.getX(i+2)??i+2)
  }
  if(!take.length)throw new Error('未找到门组件 '+mesh.name)
  const piece=new Mesh(source.clone(),mesh.material)
  piece.geometry.setIndex(take)
  mesh.geometry=source.clone()
  mesh.geometry.setIndex(keep)
  mesh.add(piece)
  return piece
}

export function installDoors(model:Object3D){
  const get=(name:string)=>model.getObjectByName(name) as Mesh
  const entry=new Group()
  entry.name='EntryPivot'
  model.add(entry)
  entry.attach(extract(get('NorthFacade_glass'),x=>x>.7))
  entry.position.x=-.94
  const doors:{group:Group,axis:'x'|'z',travel:number,center:Vector3}[]=[]
  const suffix=(i:number)=>i?String(i).padStart(3,'0'):''
  function door(leaf:Mesh,axis:'x'|'z',travel:number){
    const group=new Group()
    const center=new Box3().setFromObject(leaf).getCenter(new Vector3())
    model.add(group)
    group.attach(leaf)
    doors.push({group,axis,travel,center})
    return group
  }
  for(let i=0;i<6;i++){
    const leaf=get('Door_leaf'+suffix(i))
    const axis=i<4?'z':'x'
    const {x,z}=leaf.position
    const handle=extract(get('Structure_metal'),(px,_y,pz)=>Math.abs(x-px)<.46&&Math.abs(z-pz)<.46)
    door(leaf,axis,[.91,.91,.96,.96,.87,-.9][i]).attach(handle)
  }
  for(let i=0;i<3;i++){
    const group=door(get('Sliding_door_leaf'+suffix(i)),i?'x':'z',i?-.82:-.8)
    for(const name of ['pull','inset_panel'])group.attach(get('Sliding_door_'+name+suffix(i)))
    for(const name of ['roller','hanger'])for(const j of [2*i,2*i+1])group.attach(get('Sliding_door_'+name+suffix(j)))
  }
  // 进入门洞前打开，离开后复位。用人物位置驱动，跟随相机本身不会触发开门。
  return (p?:{x:number,z:number}, opened?:boolean[])=>{
    for(const [index,{group,axis,travel,center}] of doors.entries()){
      if (opened) {
        group.position[axis]=travel*(opened[index]?1:0)
        group.updateMatrixWorld(true)
        continue
      }
      const d=p?Math.hypot(p.x-center.x,p.z-center.z):2
      const t=Math.max(0,Math.min(1,(1.55-d)/.8))
      group.position[axis]=travel*t*t*(3-2*t)
      group.updateMatrixWorld(true)
    }
  }
}

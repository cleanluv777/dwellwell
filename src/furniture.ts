import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three'

// 两个查看入口共用同一套家具。坐标为模型导出后的世界米制坐标。
export function furnish(house:Object3D){
  const get=(name:string)=>{
    const obj=house.getObjectByName(name)
    if(!obj)throw new Error('缺少家具 '+name)
    return obj
  }
  // 餐厅模型以 5 cm 为地坪，室内成品地面为 16 cm。桌裙给膝盖让出空间。
  get('Dining5_3').position.y+=.11
  for(const side of ['north','south','east','west']){
    const apron=get('Dining_table_apron_'+side)
    apron.scale.y*=.45
    apron.position.y+=.023
  }
  for(const side of ['north','south']){
    for(let i=0;i<4;i++){
      const chair=get('Dining_'+side+'_chair'+(i?'00'+i:''))
      chair.position.x+=(1.5-i)*.06
      chair.position.z+=side==='south'?.10:-.04
    }
  }

  // 原水槽沿低于台面，水盆被整块台面遮住。
  get('Kitchen_sink_rim').position.y+=.024
  get('Kitchen_sink_basin').position.y+=.027

  // 给泳池台阶留出上下水通道。
  for(const prefix of ['Lounger_oak_frame','Lounger_cushion','Reclined_lounger_back']){
    for(const suffix of ['','001'])get(prefix+suffix).position.x+=.65
  }

  // 书桌、床头灯使用实际台面高度，不再把旧户型的凳子叠在书桌椅上。
  const box=(parent:Object3D,name:string,color:number,w:number,h:number,d:number,x:number,y:number,z:number)=>{
    const o=new Mesh(new BoxGeometry(w,h,d),new MeshStandardMaterial({color}))
    o.name=name;o.position.set(x,y,z);parent.add(o)
    return o
  }
  const laptop=new Group()
  laptop.name='Laptop'
  laptop.position.set(6.37,.95,-2)
  get('Room8Desk').add(laptop)
  box(laptop,'Laptop_base',0x79868e,.30,.018,.40,0,.009,0)
  box(laptop,'Laptop_keyboard',0x222b31,.16,.005,.35,.017,.020,0)
  box(laptop,'Trackpad',0xabb5b7,.065,.005,.14,-.097,.020,0)
  const lid=box(laptop,'Laptop_lid',0x263338,.016,.275,.402,.164,.152,0)
  lid.rotation.z=-.18
  const display=box(lid,'Laptop_display',0x122028,.004,.244,.374,-.009,0,0)
  display.material.emissive.set(0x468aa1)
  display.material.emissiveIntensity=0
  for(const [id,x,z] of [['Primary',6.68,3.1],['Child',4.73,-.75]] as const){
    const lamp=new Group()
    lamp.name=id+'BedLamp'
    lamp.position.set(x,.63,z)
    house.add(lamp)
    box(lamp,'Foot',0x83593b,.16,.025,.16,0,.013,0)
    box(lamp,'Stem',0xb78d56,.023,.28,.023,0,.15,0)
    const shade=new Mesh(new CylinderGeometry(.093,.135,.17,24),new MeshStandardMaterial({color:0xffebc0}))
    shade.name=id+'Shade'
    shade.position.y=.30
    lamp.add(shade)
  }
}

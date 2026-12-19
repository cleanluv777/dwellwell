import { clamp, distance, segment, type Point, type Blocked, type Rect } from './navigation.ts'
import { space, type Player } from './model.ts'
import type { State } from '../simulation.ts'

export const labels:Record<string,string>={
  SitIdle:'坐下',LeanBack:'靠坐休息',WatchTV:'观看电视',ReadBook:'阅读书籍',Sleep:'躺下休息',Dawn:'睡到次日 07:00',wake:'选择次日起床时间',takeBook:'拿起茶几上的书',returnBook:'把书放回茶几',bedLight:'开关床头灯',
  UseComputer:'使用电脑',Daily:'换日常装',Night:'换睡衣',Swimwear:'换泳装',PickUp:'取出食材',WashFood:'清洗食材',WashHands:'洗手',
  Cook:'烹饪',Eat:'坐下用餐',Shower:'淋浴',vent:'切换排风',hood:'切换油烟机',purifier:'切换空气净化',cooling:'切换空调',
  cooler:'目标温度 −1 °C',warmer:'目标温度 +1 °C',light:'开关灯光',dim:'调节亮度',tone:'切换色温',curtain:'开合窗帘',mode:'切换房间模式',
  can:'拿起水壶',drop:'放回水壶',FillCan:'给水壶装水',WaterPlants:'浇花',pump:'自动灌溉',EnterPool:'沿台阶入水',ExitPool:'上岸',
  garage:'开关车库门',car:'检查车门',entry:'开关入户门',home:'回家模式',away:'离家模式',meter:'查看配电箱',
  security:'打开安全中控',alarm:'触发安全演示',handle:'处理告警',Idle:'站立',Run:'跑步',Walk:'行走',Swim:'游泳',SwimIdle:'踩水'
}
export type Site=Point & {id:string,name:string,node:string,room:string,yaw:number,actions:string[],end:Point,height:number,range:number,bed?:Rect}
const N=Math.PI,S=0,E=N/2,W=-E
function site(id:string,name:string,node:string,room:string,x:number,z:number,yaw:number,actions:string[],ex=x,ez=z,height=0,range=1.35):Site{
  return {id,name,node,room,x,z,yaw,actions,end:{x:ex,z:ez},height,range}
}
// 床边任一可见位置都能选中床。真正上床仍沿无碰撞路线先到床尾，再对齐枕头。
function bed(id:string,name:string,node:string,room:string,x:number,z:number,yaw:number,ex:number,ez:number,bounds:Rect):Site{
  return {...site(id,name,node,room,x,z,yaw,['Sleep','Dawn','wake'],ex,ez,.90),bed:bounds}
}
const seat=['SitIdle','LeanBack','WatchTV','ReadBook']
const panel=['light','dim','tone','curtain','mode']
export const sites:Site[]=[
  site('front','入户门','EntryPivot','yard',1.20,-6.90,S,['entry','home','away']),
  site('back','入户门','EntryPivot','hall',1.20,-5.35,N,['entry','home','away']),
  site('sofa','沙发 · 中座','Long_sofa_cushion001','living',-1.55,3.25,E,seat,-2.39,3.25,.63),
  site('left','沙发 · 北座','Long_sofa_cushion','living',-1.55,2.60,E,seat,-2.39,2.60,.63),
  site('right','沙发 · 南座','Long_sofa_cushion002','living',-1.55,3.90,E,seat,-2.39,3.90,.63),
  site('book','电视柜上的书','TableBook','living',1.22,2.69,E,['takeBook','returnBook']),
  site('bedlight','主卧床头灯','PrimaryBedLamp','primary',6.15,4.85,E,['bedLight']),
  site('studyLight','儿童房床头灯','ChildBedLamp','study',4.78,-1.36,S,['bedLight']),
  site('chair','北侧阅读椅','North_armchair_cushion','living',-.55,1.87,S,['ReadBook','SitIdle','LeanBack'],-.55,1.16,.63),
  site('south','南侧阅读椅','South_armchair_cushion','living',-.55,3.33,N,['ReadBook','SitIdle','LeanBack'],-.55,4.04,.63),
  site('living','客厅中控屏','LivingPanel','living',1.00,4.08,E,['security',...panel]),
  site('air','空调与净化','AirPanel','living',1.00,1.00,E,['cooling','cooler','warmer','purifier']),
  site('primary','主卧面板','PrimaryPanel','primary',4.53,2.35,N,panel),
  site('study','儿童房面板','StudyPanel','study',4.19,-3.05,N,panel),
  bed('bed','主卧大床','Room11_mattress','primary',4.39,3.23,W,5.76,3.23,[4.74,2.71,6.8,4.51]),
  bed('single','儿童房单人床','Room8_mattress','study',3.96,-3.04,N,3.96,-1.69,[3.46,-2.70,4.46,-.64]),
  // 两间老人房共用同一套模型，导出时按顺序为第二张床添加 001 后缀。
  bed('elder1','老人房1大床','Room1Elder_mattress001','room4',-4.39,-4.28,E,-5.76,-4.28,[-6.90,-4.88,-4.74,-2.925]),
  bed('elder2','老人房2大床','Room1Elder_mattress','room1',-4.39,3.22,E,-5.76,3.22,[-6.90,2.625,-4.74,4.58]),
  site('closet','衣帽间衣柜','WardrobeL','primary',3.60,2.35,N,['Daily','Night','Swimwear']),
  site('desk','儿童房书桌','Laptop_keyboard','study',5.73,-2.58,E,['UseComputer'],5.83,-2.00,.63),
  site('cold','冰箱','FridgePivot','kitchen',-.25,-4.67,N,['PickUp']),
  site('sink','厨房水槽','Kitchen_sink_rim','kitchen',-1.35,-4.75,S,['WashHands','WashFood']),
  site('stove','灶台','Kitchen_hob_glass','kitchen',-2.20,-4.96,N,['Cook','hood','alarm']),
  site('meal','餐桌','Dining_south_chair003','dining',.59,-1.11,N,['Eat','SitIdle'],-.03,-1.12,.59),
  site('basin','洗手台','MasterBath_ceramic_basin','bath',3.98,.45,N,['WashHands']),
  site('bath','主卧卫面板','BathPanel','bath',5.00,.95,S,['vent']),
  site('help','老人房1紧急呼叫器','CallButton','room4',-5.93,-2.67,W,['alarm']),
  site('shower','淋浴区','MasterBath_shower_head','bath',5.40,.45,N,['Shower']),
  site('meter','家庭配电箱','GridMeter','service',3.20,-4.20,E,['meter']),
  site('tank','储水罐 · 500 L','RainTank','yard',-8.80,-6.55,N,['can','FillCan','drop','pump']),
  site('flowers','前院花坛','Front_flower_bed','yard',-.41,6.55,S,['WaterPlants']),
  site('west','西侧花坛','West_garden_bed','yard',-8.30,1.08,W,['WaterPlants']),
  site('pool','泳池台阶','PoolWater','yard',-7.71,-9.45,N,['EnterPool'],-7.71,-11.68,0,1.5),
  site('sensor','泳池感应器','PoolSensor','yard',-2.48,-9.55,S,['alarm']),
  site('lounge','池畔躺椅','Lounger_cushion001','yard',-4.93,-9.64,N,['LeanBack','SitIdle'],-5.55,-9.74,.412),
  site('garage','车库门磁','GaragePanel','yard',6.20,-10.14,E,['garage','alarm']),
  site('garageIn','车库内开关','GarageSensor','garage',7.30,-10.24,W,['garage']),
  site('car','车辆','Car_lower_body','garage',7.45,-11.65,E,['car'])
]
export const poolExit=site('exit','泳池台阶','PoolWater','pool',-7.71,-11.68,N,['ExitPool'],-7.71,-9.45)
export function choices(site:Site,p:Player,s:State){
  const list=site.actions.filter(k=>{ // 按库存与活动状态筛选可执行行为。
    switch(k){
      case 'takeBook':return !p.book
      case 'returnBook':return p.book
      case 'PickUp':return p.food==='empty'
      case 'Cook':return p.food==='clean'||p.food==='raw'
      case 'WashFood':return p.food==='raw'
      case 'Eat':return p.food==='meal'
      case 'can':return !p.holding
      case 'drop':return p.holding
      case 'FillCan':return p.holding&&p.can<5&&p.tank>0
      case 'WaterPlants':return p.holding&&p.can>0
      case 'alarm':return s.alert!=='pending'&&s.alert!=='confirmed'
      default:return true
    }
  })
  if(site.actions.includes('alarm')&&(s.alert==='pending'||s.alert==='confirmed'))list.unshift('handle') // 报警期间显示联动处理入口。
  return list
}
export function interactionPoint(p:Point,site:Site):Point{
  if(!site.bed)return site
  // 将视线终点留在床框碰撞盒外，仍需通过其余墙体和家具的遮挡检测。
  const [x0,z0,x1,z1]=site.bed
  return {x:clamp(p.x,x0-.06,x1+.06),z:clamp(p.z,z0-.06,z1+.06)}
}
export function candidates(p:Player,s:State,yaw:number,wall:Blocked){
  if(p.swimming)return distance(p,poolExit)<1.55||p.needs[0]<12?[poolExit]:[]
  const scored:{site:Site,score:number}[]=[]
  const room=space(p)
  for(const site of sites){
    if(site.bed&&site.room!==room)continue
    const target=interactionPoint(p,site)
    const d=distance(p,target)
    if(d>site.range||!choices(site,p,s).length||!segment(p,target,wall))continue
    if((site.id==='front'&&p.z>=-6.0)||(site.id==='back'&&p.z<-6.0))continue
    // 朝向和镜头方向各贡献一部分优先级，近距离仍可操作身侧家具。
    const bearing=Math.atan2(target.x-p.x,target.z-p.z) // 由水平坐标求目标相对 +Z 的夹角。
    const score=d-.15*Math.cos(bearing-p.yaw)+.18*Math.cos(bearing+yaw) // 夹角余弦即单位向量点积。
    scored.push({site,score}) // 收集可见目标。
  }
  return scored.sort((a,b)=>a.score-b.score).map(v=>v.site) // 按距离及朝向排序，返回目标列表。
}

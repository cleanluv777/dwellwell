import { distance, segment, type Point, type Blocked } from './navigation.ts'
import type { Player } from './model.ts'
import type { State } from '../simulation.ts'

export const labels:Record<string,string>={
  SitIdle:'坐下',LeanBack:'靠坐休息',WatchTV:'观看电视',ReadBook:'阅读书籍',Sleep:'躺下休息',Dawn:'睡到次日 07:00',wake:'选择次日起床时间',takeBook:'拿起茶几上的书',returnBook:'把书放回茶几',bedLight:'开关床头灯',
  UseComputer:'使用电脑',Daily:'换日常装',Night:'换睡衣',Swimwear:'换泳装',PickUp:'取出食材',WashFood:'清洗食材',WashHands:'洗手',
  Cook:'烹饪',Eat:'坐下用餐',Shower:'淋浴',vent:'切换排风',hood:'切换油烟机',purifier:'切换空气净化',cooling:'切换空调',
  cooler:'目标温度 −1 °C',warmer:'目标温度 +1 °C',light:'开关灯光',dim:'调节亮度',tone:'切换色温',curtain:'开合窗帘',mode:'切换房间模式',
  can:'拿起水壶',drop:'放回水壶',FillCan:'给水壶装水',WaterPlants:'浇花',pump:'自动灌溉',EnterPool:'沿台阶入水',ExitPool:'上岸',
  garage:'开关车库门',car:'检查车门',entry:'开关入户门',home:'回家模式',away:'离家模式',meter:'查看配电箱',
  alarm:'触发安全演示',handle:'处理告警',Idle:'站立',Run:'跑步',Walk:'行走',Swim:'游泳',SwimIdle:'踩水'
}
export type Site=Point & {id:string,name:string,node:string,room:string,yaw:number,actions:string[],end:Point,height:number,range:number}
const N=Math.PI,S=0,E=N/2,W=-E
function site(id:string,name:string,node:string,room:string,x:number,z:number,yaw:number,actions:string[],ex=x,ez=z,height=0,range=1.35):Site{
  return {id,name,node,room,x,z,yaw,actions,end:{x:ex,z:ez},height,range}
}
const seat=['SitIdle','LeanBack','WatchTV','ReadBook']
const panel=['light','dim','tone','curtain','mode']
export const sites:Site[]=[
  site('front','入户门','EntryPivot','yard',2.28,4.62,N,['entry','home','away']),
  site('back','入户门','EntryPivot','dining',2.27,3.61,S,['entry','home','away']),
  site('sofa','沙发 · 中座','Sofa_seat001','living',-.1,1.98,S,seat,-.1,1.52,.71),
  site('left','沙发 · 西座','Sofa_seat','living',-.76,1.98,S,seat,-.76,1.54,.71),
  site('right','沙发 · 东座','Sofa_seat002','living',.56,1.98,S,seat,.56,1.54,.71),
  site('book','茶几','TableBook','living',-.23,3.14,N,['takeBook','returnBook']),
  site('bedlight','主卧床头灯','Table_lamp_shade001','primary',-2.85,-3.25,W,['bedLight']),
  site('studyLight','次卧床头灯','Table_lamp_shade003','study',.71,-3.26,W,['bedLight']),
  site('chair','阅读椅','Reading_chair_seat','living',-5.13,2.23,N,['ReadBook','SitIdle','LeanBack'],-5.13,2.82,.68),
  site('living','客厅面板','LivingPanel','living',-1.74,1.33,N,panel),
  site('air','空调与净化','AirPanel','living',-1.78,.22,S,['cooling','cooler','warmer','purifier']),
  site('primary','主卧面板','PrimaryPanel','primary',-2.76,-1.26,S,panel),
  site('study','次卧面板','StudyPanel','study',.36,-1.26,S,panel),
  site('bed','主卧大床','Mattress','primary',-3.25,-2.43,E,['Sleep','Dawn','wake'],-4.13,-2.56,.90),
  site('single','次卧单人床','Mattress001','study',-.73,-1.28,S,['Sleep','Dawn','wake'],-.72,-2.58,.90),
  site('closet','衣柜','WardrobeL','primary',-5.95,-1.005,N,['Daily','Night','Swimwear']),
  site('desk','书桌','Laptop_keyboard','study',.34,-1.38,E,['UseComputer'],.45,-1.89,.625),
  site('cold','冰箱','FridgePivot','kitchen',5.12,1.39,E,['PickUp']),
  site('sink','厨房水槽','Sink_rim','kitchen',5.53,1.76,E,['WashHands','WashFood']),
  site('stove','灶台','Induction_cooktop','kitchen',5.52,2.9,E,['Cook','hood','alarm']),
  site('meal','餐桌','MealChair','dining',4.16,2.65,W,['Eat','SitIdle'],3.67,2.65,.675),
  site('basin','洗手池','Vanity_counter','bath',3.15,-2.64,E,['WashHands']),
  site('bath','浴室面板','BathPanel','bath',3.43,-1.28,S,['vent']),
  site('help','紧急呼叫器','CallButton','bath',2.33,-1.95,W,['alarm']),
  site('shower','淋浴区','Shower_tray','bath',2.35,-3.38,N,['Shower']),
  site('meter','家庭配电箱','GridMeter','service',5.76,-1.46,E,['meter']),
  site('tank','储罐 · 500 L','RainTank','yard',-7.33,4.56,N,['can','FillCan','drop','pump']),
  site('flowers','前院花坛','Front_flower_bed','yard',-.44,6.63,S,['WaterPlants']),
  site('west','西侧花坛','West_garden_bed','yard',-8.30,2.42,W,['WaterPlants']),
  site('pool','泳池台阶','PoolWater','yard',-7.71,5.85,S,['EnterPool'],-7.71,7.78,0,1.5),
  site('sensor','泳池感应器','PoolSensor','yard',-2.48,5.49,S,['alarm']),
  site('lounge','池畔躺椅','Lounger_cushion001','yard',-5.58,9.66,N,['LeanBack','SitIdle'],-6.2,9.65,.412),
  site('garage','车库门磁','GaragePanel','yard',10.26,4.37,N,['garage','alarm']),
  site('garageIn','车库内开关','GarageSensor','garage',10.08,3.26,S,['garage']),
  site('car','车辆','Car_lower_body','garage',9.99,.78,W,['car'])
]
export const poolExit=site('exit','泳池台阶','PoolWater','pool',-7.71,7.78,N,['ExitPool'],-7.71,5.85)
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
export function candidates(p:Player,s:State,yaw:number,wall:Blocked){
  if(p.swimming)return distance(p,poolExit)<1.55||p.needs[0]<12?[poolExit]:[]
  const scored:{site:Site,score:number}[]=[]
  for(const site of sites){
    const d=distance(p,site)
    if(d>site.range||!choices(site,p,s).length||!segment(p,site,wall))continue
    if((site.id==='front'&&p.z<4.1)||(site.id==='back'&&p.z>=4.1))continue
    // 朝向和镜头方向各贡献一部分优先级，近距离仍可操作身侧家具。
    const bearing=Math.atan2(site.x-p.x,site.z-p.z) // 由水平坐标求目标相对 +Z 的夹角。
    const score=d-.15*Math.cos(bearing-p.yaw)+.18*Math.cos(bearing+yaw) // 夹角余弦即单位向量点积。
    scored.push({site,score}) // 收集可见目标。
  }
  return scored.sort((a,b)=>a.score-b.score).map(v=>v.site) // 按距离及朝向排序，返回目标列表。
}

# 宜居四境 · DwellWell（15 空间评审版）

> **评审分支：** `review/new-house-walls`  
> **当前小组 `main`：** 仍为 GitHub 1.4.0 基线 `46e3429`，本分支尚未合并。  
> 本分支用于小组成员查看、试运行和讨论，不直接改动 `main`。

![新 15 空间版本的舒适页](docs/round-check/comfort-layout.png)

## 这个版本是什么

本分支在 GitHub 1.4.0 的应用壳层、模拟生活、自由漫游、光伏/雨水、自动导览和空间图层基础上，换入了新的 **15 空间户型模型**，并完成了一轮舒适、安全和智慧家居细化。

### 新户型

- 8 个功能房间扩展为 **15 个空间**：客厅、餐厅、厨房、主卧、儿童房、主卫、储物间、玄关、老人房1/2、老人房1卫/2卫、老人浴室、儿童房卫、主人衣帽间。
- 新模型使用 `public/models/dwellwell-walls.glb`，由 `scripts/walls_house_blender.py` 生成；旧 `dwellwell.glb` 仅作为隐藏兼容挂点来源，不参与画面渲染。
- 新增 `walls.html` 墙体查看页，可按房间检查新户型。

### 模型补全

- 主卧投影仪从东墙靠窗侧移到投影幕正对面的东墙正中心。
- 客厅电视与电视背景墙重新居中，使电视正对西侧长沙发；电视柜保留上/下柜，开放格移到电视北侧，移除会与电视冲突的深色展示柜。
- 客厅西侧高柜由三扇门改为两扇门。
- 厨房地面改为陶瓷砖，与客餐厅木地板区分。
- 每个房间都补齐了顶灯和墙面开关；餐厅另有一盏餐桌顶灯，客厅、主卧、儿童房的灯仍接入原有智能灯光控制。
- 老人房1和老人房2的床头两侧都设置呼叫铃，分别覆盖床的北侧和南侧。
- 儿童房移除电视机，并从房间设备读数中移除屏幕一项；快捷工具栏视点覆盖全部 15 个房间，并按“卧室 + 独立卫生间”相邻排列。

### 安全

- 求助点从 1 个扩展到 **5 个**：老人房1/2床头、老人房1卫东墙、老人房2卫东墙、老人浴室。
- 安全页可在五个求助点之间切换，事件名、报警灯、摄像头和房间高亮同步。
- 选择老人求助时自动隐藏屋顶和车库顶，保留外墙，便于查看室内。

### 舒适页

- 分为 **局部分析** 与 **空间分析** 两大分类。
- 局部分析保留模拟时间、室外天气、自然通风和空气分析（原四个入口）。
- 空间分析提供室内温度、湿度、PM2.5、活动（人流路线）。
- 温度/湿度支持 **10 扇窗独立开关**，采用药丸型 Switch；PM2.5 保留原两窗。
- 新增老人浴室淋浴，主卫淋浴与老人浴室淋浴可分别或同时开启。
- 总览图层按标准状态计算，标准窗户/窗帘状态写入了「模拟方法与数据范围」。

### 智慧家居

- 存在感应改为储物间、厨房、老人浴室三个实体传感器；自动照明驱动对应感应灯。
- 房间模式板块重排为：全屋场景 → 存在感应 → 选择房间 → 房间模式 → 该房间设备和数据。
- 儿童房移除观影模式和电视机；全屋观影时儿童房落在节能。
- 睡眠模式支持 30/60/90 分钟定时；到期后灯保持关闭、窗帘打开。
- 主卧北墙电视改为西墙可收起投影幕布 + 东墙投影仪，观影视点朝幕布。

### 活动路线

- 老人：玄关、客厅、餐厅、老人房1及房间内点位、老人浴室。
- 成人：玄关、客厅、餐厅、厨房（储物柜点位）、主人衣帽间、主卧卫生间、主卧。
- 儿童：玄关、储物间、餐厅、客厅、儿童房、儿童房卫生间。

## 与 GitHub 1.4.0 的完整对比

- [HTML 对比报告](docs/github-compare/index.html)
- [PDF 对比报告](docs/github-compare/DwellWell-GitHub-功能对比.pdf)

报告包含新旧并排截图、功能矩阵、模型和文件差异、测试结果，以及 GitHub 1.4.0 能力保留/改写清单。

其它阶段报告：

- [舒适与安全细化](docs/comfort-check/index.html)
- [上一轮细化](docs/refinement-check/index.html)
- [15 空间集成对照](docs/integration-check/index.html)

旧版 1.4.0 说明保留在 [README-1.4.0.md](README-1.4.0.md)。

## 本地运行

```sh
npm ci
npm run dev
```

生产构建与预览：

```sh
npm run build
npm run preview
```

## 验证命令

```sh
npm run typecheck
npm test
npm run test:life
npm run test:walk
npm run test:ui
npm run build
```

墙体查看页验证：

```sh
$env:WALLS_URL = "http://127.0.0.1:4173/walls.html"
node tests/walls-viewer.mjs
```

当前评审分支验证结果：

- `npm test`：43 / 43
- `npm run test:life`：35 / 35
- `npm run test:walk`：19 / 19
- `npm run test:ui`：18 / 18
- `npm run build`：通过
- `walls-viewer`：`errors: []`

## 目录说明

| 目录 | 内容 |
| --- | --- |
| `public/models/dwellwell-walls.glb` | 新 15 空间主模型 |
| `scripts/walls_house_blender.py` | 新户型墙体生成脚本 |
| `assets/DwellWell-walls.blend` | 新户型 Blender 源文件 |
| `src/compat.ts` | 1.4.0 旧挂点与新模型的兼容层 |
| `src/walls-viewer.ts` / `walls.html` | 新户型墙体查看页 |
| `src/layerPanel.ts` | 图层、药丸 Switch、标准态与实时控制 |
| `src/layerScene.ts` / `src/layerData.ts` | 空间分析、活动路线与窗户数据 |
| `src/scene.ts` | 新模型、窗扇、投影幕、屋顶隐藏等场景逻辑 |
| `docs/github-compare/` | 当前 GitHub 与本工程的完整对比报告 |
| `docs/comfort-check/` | 舒适页与安全细化报告 |
| `docs/round-check/` | 本轮实机截图 |

## 旧版

GitHub 1.4.0 的旧代码和历史说明仍保留在提交 `46e3429` 上：

- `git checkout 46e3429`
- 或查看本分支的 [README-1.4.0.md](README-1.4.0.md)

`main` 在本评审分支合并前不会变化。

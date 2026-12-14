# 弹射对决 · Boll Duel

一个纯前端的**单机回合制弹射对战小游戏**：调角度、控力度、看风向，把炮弹送到对手脚下。
参考经典 Q 版弹射玩法的操作手感，但美术、音效、代码全部原创，**与《弹弹堂》及第七大道无关**。

> 学习用途 · 非官方同人作品 · 不商用

- 在线地址（GitHub Pages 项目站点）：<https://sichil.github.io/bollbolltang/>
- 技术栈：Vite 7 + TypeScript 5 + Canvas 2D + Matter.js 0.20
- 两张地图：**几何空间**（科幻黑 · 中部虚空 + 空气墙 + 随机空心几何障碍）与 **晴空草原**（经典起伏地形）
- 无后端、无密钥、无运行时外部请求；构建产物即部署产物

| 开始页：选角色 + 选地图 + 难度 | 对局：几何空间 |
| --- | --- |
| ![开始页](docs/screenshot-start.png) | ![对局画面](docs/screenshot-game.png) |

| 出手瞬间 | 中部随机几何障碍 |
| --- | --- |
| ![炮弹飞行](docs/screenshot-flight.png) | ![几何障碍](docs/screenshot-obstacle.png) |

| 晴空草原（经典图） |
| --- |
| ![草原对局](docs/screenshot-meadow.png) |

<p align="center">
  <img src="docs/screenshot-mobile.png" width="260" alt="手机竖屏布局" />
  <br />
  <sub>手机竖屏：相机自动把双方纳入画面，底部是大号触屏操作区</sub>
</p>

---

## 快速开始

需要 Node.js ≥ 20（开发时使用 Node 24 / npm 11）。

```bash
npm install
npm run dev      # 本地开发，默认 http://localhost:5178/bollbolltang/
npm run build    # 类型检查 + 生产构建，产物在 dist/
npm run preview  # 预览构建产物，默认 http://localhost:4178/bollbolltang/
npm run test     # 单元测试 + 无头整局对战测试
```

> 注意：因为 `base` 配成了 `/bollbolltang/`，`dev` / `preview` 的地址**带仓库名子路径**，
> 直接打开 `http://localhost:5178/` 会 404，这是正常现象。

### 调试与复现

| URL 参数 | 作用 |
| --- | --- |
| `?debug=1` | 左上角显示 FPS / 阶段 / 风 / 血量 / 种子，并暴露 `window.__boll` 便于调参 |
| `?seed=20240608` | 固定随机种子（地形、风向、AI 误差都可复现同一条轨迹） |
| `?map=geometry` / `?map=meadow` | 直接指定地图（`geometry` 几何空间、`meadow` 晴空草原） |

```js
// 浏览器控制台（?debug=1 时可用）
__boll.match.state.player.angleDeg = 52; // 直接改角度
__boll.match.state.wind;                 // 当前风力
__boll.CONFIG.physics.gravity = 1100;    // 实时改重力，下一帧生效
```

---

## 怎么玩

| 操作 | 桌面 | 手机 / 平板 |
| --- | --- | --- |
| 移动 | `A` / `D` 或 `←` / `→` | 底部 `◀` `▶` 按住 |
| 调整角度 | `↑` / `↓` 按住，或 **在画面上拖拽** | 拖拽画面，或点 `◀` `▶` 角度按钮 |
| 蓄力 / 发射 | 按住 `空格`，松手发射 | 按住「蓄力」按钮，松手发射 |
| 暂停 / 重开 | `P` / `Esc`、`R` | 右侧 `⏸`、`⟳` |
| 音效开关 | `M` | 右侧 `♪` |

规则：

- 双方血量各 120，先打空对手血量者获胜。
- 每回合风向随机（箭头 + 数值，正数向右）。顺风打远，逆风要抬角度或加力。
- 炮弹落地会爆炸，**擦边也能磨血**；直接命中伤害最高（按撞击速度结算）。
- 瞄准时只会显示一小段（约 0.6 秒）的虚线提示，完整弹道要自己估。
- 每回合有移动距离上限（蓝色进度条）和 35 秒出手时限，超时会按当前角度自动发射。
  顶着空气墙/地图边界时**不会**消耗这个上限，往回走随时都走得动。
- 蓄力越久初速越大；角度限制在 8°–85°。
- 开局前可选角色，**只影响外观，不影响数值**；AI 每局会随机用另一个角色当对手。
- 开局前可选地图，两张图的地形机制不同（见下节）。

---

## 角色

开始页顶部可以横向滑动选人（选择会记在 `localStorage`，下次自动带出）。角色分两类，共 6 个：

| 角色 | 类型 | 特征 | 配色 |
| --- | --- | --- | --- |
| **大肥鱼** | 原画立绘 | 蓝鲸女仆：女仆发箍、鲸耳、鲸尾、白围裙 | 藏青 + 白 |
| **gpt** | 原画立绘 | 银鳞龙姬：龙角、龙翼、龙尾 | 白 + 淡紫 |
| **seed** | 原画立绘 | 电光少女：紫青马尾、耳机、工牌 | 紫 + 青 |
| **小肥鱼** | 手绘 Q 版 | 大肥鱼的简化版 | 藏青 + 白 |
| **白龙** | 手绘 Q 版 | 角、翼、龙尾 + 星形徽记 | 白 + 淡紫 |
| **星芽** | 手绘 Q 版 | 电光马尾 + 耳机 + 闪电徽记 | 紫 + 青 |

**碰撞盒**（世界像素，脚底对齐地面；不同身材单独配置，面积控制在 ±10% 内，避免"选谁更吃亏"）：

| 角色 | 视觉高度 | 碰撞盒 | 面积 |
| --- | --- | --- | --- |
| 大肥鱼 | ≈93 px | 36 × 58 | 2088 |
| gpt / seed | ≈101 px | 28 × 64 | 1792 |
| 小肥鱼 / 白龙 / 星芽 | ≈84 px | 38 × 50（默认） | 1900 |

改某个角色的手感：在 [`characters.ts`](src/game/characters.ts) 里加 `hitbox: { width, height }`；不写就用 `CONFIG.fighter` 的默认值。

- **原画立绘**：`src/assets/characters/*.webp`，透明底，由 [`scripts/prepare_sprites.py`](scripts/prepare_sprites.py) 从白底参考图抠图 + 缩放得到；在角色表里 `import` 进来，Vite 会输出带内容哈希的地址（改图即换 URL，不会被浏览器旧缓存拖住），游戏里直接 `drawImage`，左右朝向靠镜像。
- 抠图后会残留少量"被头发/裙摆围住的白块"（flood fill 进不去）。用 [`scripts/find_holes.py`](scripts/find_holes.py) 出带编号的预览图标出这些白块，再用 [`scripts/punch_holes.py`](scripts/punch_holes.py) 按坐标挖成透明：`python scripts/punch_holes.py public/characters/fish.webp --points "97,383;513,377"`。
- **手绘 Q 版**：由 [`src/render/chibi.ts`](src/render/chibi.ts) 用 Canvas 现画，零素材依赖。
- 两套都走同一个 `drawCharacter()`：立绘没加载完或加载失败时自动回落到手绘版本，不会白屏。
- 立绘角色没有炮管，战场上会用一支同色小箭头标出瞄准方向。
- 同一套绘制/贴图函数同时用于开始页卡片和战场，所以两处永远一致。

### 怎么再加一个角色

只改 [`src/game/characters.ts`](src/game/characters.ts)：往 `CHARACTERS` 里追加一条即可，开始页会自动多出一张卡，AI 也会把它纳入随机池。

**A. 直接贴立绘（最省事）**

```ts
{
  id: 'my-char',
  name: '新角色',
  tagline: '一句话介绍',
  // 下面这些是"立绘加载失败时的兜底配色"，可以照抄同色系角色
  skin: '#ffe7d9', skinShade: '#f2c6b3',
  hair: { base, shade, light, length: 'long' },
  dress: { main, shade, trim, apron? },
  eye, accent, bow,
  shell, trail,
  sprite: myCharSprite,             // 顶部 import 进来，文件放 src/assets/characters/
  spriteScale: 1.2,                 // 相对 128 单位身高，按立绘比例微调
}
```

```ts
import myCharSprite from '../assets/characters/my-char.webp';
```

准备透明底 WebP（脚本默认输出到 `src/assets/characters/`）：

```bash
python scripts/prepare_sprites.py 原图.png my-char --height 800
# 三视图可以用 --crop x0,y0,x1,y1 先裁出正面
```

**B. 手绘 chibi**

```ts
{
  id, name, tagline, skin, skinShade,
  hair: { base, shade, light, length: 'long' | 'ponytail' },
  dress: { main, shade, trim, apron? },
  eye, accent, bow,
  tail?: 'whale' | 'dragon',        // 尾巴造型
  wings?: true, horns?: true,       // 龙翼 / 龙角
  frill?: true,                     // 女仆发箍
  headset?: true,                   // 耳机
  mark?: 'whale' | 'star' | 'bolt', // 胸前徽记
  shell, trail,
}
```

需要新的发型/饰品时，在 [`src/render/chibi.ts`](src/render/chibi.ts) 的 `accessories()` / `backHair()` 里加一个分支；坐标以「脚底为原点、头顶约 -128」的本地单位绘制。

---

## 地图

开始页中间可以横滑选图，选择会记在 `localStorage`（`?map=` 参数可覆盖）。

| 地图 | 风格 | 地形机制 |
| --- | --- | --- |
| **几何空间**（新，默认） | 科幻黑：近黑底 + 冷色霓虹、星点、发光棱线、深渊网格 | 两侧各一块平台，中间是**虚空空白区** + 两道**空气墙**；战斗过程中中部会随机长出空心几何障碍物 |
| **晴空草原** | 白天草原：蓝天、云、草坡 | 连续起伏地形，无遮挡，最经典的一对一 |

### 几何空间的三条规则

1. **两侧对峙**：双方各站一块平台（左 688px / 右 700px 基准高度），出生点附近压平，站位稳定、瞄准干净。
2. **空气墙**：虚空两侧（x=470 / x=1130）各立一道只挡角色的隐形墙（Matter 碰撞分组 `barrier`）：
   - 角色最多走到墙前 48px（`AIR_WALL_GAP`），**进不去、也贴不近**；顶到墙会有一点冷色火花和墙面闪光提示；
   - 炮弹的碰撞掩码里没有 `barrier` 位，所以**照常穿墙飞过**。
3. **虚空**：中间那段高度图整段填成世界之外的 `VOID_Y`，所以那里没有地面。
   打短的炮弹会直接掉进虚空消失，没有落地爆炸 —— 这张图的容错更低。

### 中部随机几何障碍

- 开局 900ms 后出现第一个，之后每隔 1.65–2.9s 随机长一个，同时最多 2 个，位置/大小/自转都由种子随机。
- 形状从圆环 / 三角 / 方正 / 五边 / 六边形里随机，半径 42–88，只会出现在中部虚空范围内。
- 生命周期：**380ms 放大（带轻微过冲）→ 1500ms 停留 → 520ms 缩小并淡出**，然后消失。
- 它们是**空心**的：只有描边（12px 的环）挡炮弹，环中间可以直接穿过去 —— 既是障碍，也是「钻环」的机会。
- 实现上不走 Matter 刚体，而是解析几何（[`src/physics/obstacles.ts`](src/physics/obstacles.ts)）：
  每步沿位移采样 3 个点，算点到描边的最近距离与法线，命中就把炮弹推出环外并按法线反弹（弹性 0.58）。
  这样碰撞带和缩放动画天然同步，「环中间能穿过」也不用给多边形挖洞。
- 视觉：`#7ef0ff` 霓虹描边 + 外发光 + 内侧高光，出现瞬间有一圈扩散冲击环。

### 怎么再加一张地图

[`src/game/maps.ts`](src/game/maps.ts) 里往 `MAPS` 追加一条就行，开始页会自动多一张卡：

```ts
{
  id: 'my-map',
  name: '新地图',
  tagline: '一句话介绍（悬停提示）',
  hint: '选图卡上的一行机制提示',
  theme: 'scifi' | 'meadow',          // 决定渲染风格
  terrain: 'twin-platform' | 'rolling',
  center: { left, right } | null,     // 中间虚空 + 空气墙范围
  platformY: [left, right],           // twin-platform 时两侧平台基准高度
  obstacles: true | false,            // 中部随机几何障碍
}
```

缩略图由 [`src/render/mapPreview.ts`](src/render/mapPreview.ts) 按 `theme` / `center` 现画。
若要第三种美术风格，需要再补一套 `theme.ts` 调色板，并在 `renderer.ts` 的分支里接上。

---

## 物理与手感

- **Matter.js 负责刚体运动与碰撞**：炮弹是圆形刚体，撞地形会反弹、衰减、停下；角色是带倒角的矩形刚体（固定朝向）。
- **弹道参数由游戏逻辑控制**：重力与风力以「每步速度增量」施加（`v += (g + wind) * dt`），不依赖 Matter 的力单位换算，因此跨帧率一致、可复现。
- **固定时间步长 1/60 s** + 累加器；渲染用前后两帧位置插值，120Hz 屏幕上也不会抖。
- **角色同样吃重力**：走下坡会跟着地面下沉、走出平台会掉下去；站立时横向速度归零，不会顺着坡度慢慢下滑。
- **风力是水平加速度**（px/s²），HUD 显示的是同一个值。
- **不穿模**：出膛速度上限 1150 px/s（≈19 px/步），炮弹半径 9、地形段厚 90 且相邻段重叠，单步位移小于「直径 + 地形厚度」，无需 CCD。
- 页面切后台 / 失焦会暂停物理与计时，回来继续。

### 参数在哪

全部集中在 [`src/game/config.ts`](src/game/config.ts) 的 `CONFIG`：

| 想调什么 | 字段 |
| --- | --- |
| 重力 | `physics.gravity`（px/s²，默认 900） |
| 出膛速度范围 / 力度曲线 | `launch.minSpeed` / `launch.maxSpeed` / `launch.powerCurve` |
| 反弹、摩擦、空气阻力 | `physics.shellRestitution` / `shellFriction` / `shellFrictionAir` |
| 风力范围 | `wind.min` / `wind.max` |
| 伤害与爆炸半径 | `damage.base` / `bonus` / `refSpeed` / `splashRadius` |
| 移动预算与速度 | `fighter.moveSpeed` / `moveBudgetMs` |
| 回合时限 | `turn.timeLimitMs` / `resolveDelayMs` |
| 地形起伏 | `terrain.amplitude` / `baseline` / `maxSlope` / `spawnFlatRadius` |
| 地形破坏（可选） | `terrain.destruction.enabled` |
| 中部几何障碍的节奏/尺寸/数量 | `obstacles.growMs` / `holdMs` / `shrinkMs` / `minGapMs` / `maxActive` / `minRadius` / `maxRadius` / `thickness` |
| 障碍出现的位置范围 | `obstacles.spawnTop` / `spawnBottom` / `edgePadX` |
| 画质档位 | `effects.maxParticles` / `effects.shadow` / `physics.*Iterations` |

改完刷新页面即可生效；`?debug=1` 还能在控制台直接改 `__boll.CONFIG` 试手感。

### AI 难度在哪

[`src/game/ai.ts`](src/game/ai.ts) 是求解与误差逻辑，**难度数值**在
[`src/game/config.ts`](src/game/config.ts) 的 `ai.difficulties`：

```ts
simple: { angleError: 6, powerError: 8, windComp: 0.15, grid: 4 },
normal: { angleError: 2.6, powerError: 3.6, windComp: 0.6, grid: 3 },
hard:   { angleError: 0.8, powerError: 1.2, windComp: 0.95, grid: 2 },
```

- `angleError` / `powerError`：角度（度）与力度（百分比）的随机误差，越大越菜。
- `windComp`：风力补偿系数，1 = 完全按真实风计算，0 = 完全无视风。
- `grid`：求解网格步长，越小越精确（也越慢）。

AI 的思考/瞄准/蓄力节奏在 `ai.thinkMs` / `aimAnimateMs` / `chargeMs`。

---

## 项目结构

```
bollbolltang/
├─ index.html
├─ vite.config.ts            # base: '/bollbolltang/'
├─ .github/workflows/deploy.yml
├─ public/
│  ├─ favicon.svg / .nojekyll / THIRD_PARTY.md
├─ src/
│  ├─ main.ts                # 装配、主循环、暂停、画质档位
│  ├─ styles.css
│  ├─ game/
│  │  ├─ config.ts           # 所有可调参数（含中部障碍节奏）
│  │  ├─ maps.ts             # 地图表（风格 / 地形 / 虚空范围 / 障碍开关）
│  │  ├─ characters.ts       # 角色表（配色 + 特征开关）
│  │  ├─ match.ts            # 回合状态机（纯逻辑，可在 Node 里跑）
│  │  ├─ ballistics.ts       # 确定性试射（AI 与瞄准提示共用）
│  │  ├─ ai.ts               # 启发式瞄准 + 难度误差
│  │  ├─ math.ts / rng.ts / types.ts
│  ├─ physics/
│  │  ├─ world.ts            # Matter 世界、碰撞分组、炮弹生命周期、地形分段
│  │  ├─ terrain.ts          # 高度图生成 / 采样 / 挖坑 / 虚空段
│  │  ├─ obstacles.ts        # 中部空心几何障碍：生成、放大缩小、描边碰撞
│  │  └─ ...
│  ├─ render/
│  │  ├─ renderer.ts         # 场景（草原 / 科幻黑双套）、角色、炮弹、粒子、屏外指示
│  │  ├─ mapPreview.ts       # 选图卡缩略图
│  │  ├─ chibi.ts            # 角色绘制入口：有立绘贴图就 drawImage，否则手绘 Q 版
│  │  ├─ sprites.ts          # 立绘加载/缓存（带失败回落）
│  │  ├─ camera.ts           # 自适应缩放、跟随、震动
│  │  ├─ particles.ts / theme.ts
│  ├─ assets/characters/     # 原画立绘（透明底 WebP，由 scripts/prepare_sprites.py 生成）
│  ├─ input/controls.ts      # 键盘 / 指针 / 触屏 → 游戏动作
│  ├─ ui/hud.ts, ui/screens.ts
│  └─ audio/sfx.ts           # WebAudio 合成音效（可换成 CC0 文件）
├─ tests/                    # 52 个测试：地形/地图、弹道、AI、角色、回合、障碍、无头整局
└─ scripts/                  # 立绘处理 + 开发用截图/探针脚本（不参与构建）
```

**地形与碰撞为什么不会错位**：地形只有一份「高度图」（257 个采样的 y 值）——
物理按它生成静态分段刚体，渲染按同一数组填充地表和土层，两边天然同步。
若开启地形破坏，挖坑改的也是这份数组，然后重建受影响的分段。
「几何空间」的虚空就是把中间一段采样填成世界外的高度：物理上等于空无一物，
渲染按 `solidRuns()` 拆成两段路径，于是两边各成一块平台、中间留黑。

---

## 部署到 GitHub Pages（项目站点）

访问路径形如 `https://<用户名>.github.io/<仓库名>/`。

### 方式一：GitHub Actions（推荐，已配好）

1. 把仓库推送到 GitHub，确保默认分支叫 `main`（或修改 `.github/workflows/deploy.yml` 的 `branches`）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 推送代码后，工作流会自动 `npm ci` → `npm run test` → `npm run build` → 上传 `dist` → 发布。
4. 首次部署完成后，在 Actions 的 `deploy` 任务里能看到站点地址。

工作流已包含所需权限：

```yaml
permissions:
  contents: read
  pages: write
  id-token: write
```

### 方式二：手动发布 dist

```bash
npm run build
# 把 dist/ 里的全部文件发布到 gh-pages 分支（或用任意静态服务器托管）
npx gh-pages -d dist
```

> 用分支发布时，同样要在 Settings → Pages 里把源设为该分支的根目录。

### 换成你自己的仓库名（重要）

`base` 写死为 `/bollbolltang/`，因为 GitHub Pages 项目站点必须带仓库名前缀。
若仓库名不同，需要同步修改：

1. [`vite.config.ts`](vite.config.ts) 顶部的 `const REPO = 'bollbolltang';` —— **只改这一处就能让所有资源路径正确**。
2. [`README.md`](README.md) 里的在线地址（可选，只是文档链接）。
3. 无需改工作流；也无需改任何图片/字体/音频路径——运行时资源都走 `import.meta.env.BASE_URL`。

本项目**没有前端路由**（开始 / 对局 / 结算都是内存状态），所以子路径刷新不会 404，也不需要 hash 路由。

### 为什么子路径不会白屏

- `vite.config.ts` 的 `base` → 构建后的 `index.html` 引用 `/bollbolltang/assets/...`；
- favicon 走 Vite 的 HTML 资源重写；
- 若接入 `public/audio/` 音效，代码里用 `import.meta.env.BASE_URL` 拼路径；
- 没有 `publicPath: '/'` 之类的硬编码，也没有 CDN 外链。

---

## 测试

```bash
npm run test
```

覆盖：

- `tests/terrain.test.ts`：同种子同地形、值域、坡度上限、出生点平缓。
- `tests/geometry.test.ts`：几何空间的双平台/虚空/连续地面段、空气墙范围、障碍生成范围与节奏、放大→缩小→消失、圆环与多边形**空心**判定、同种子节奏一致、角色被墙拦住、炮弹穿墙、撞环反弹。
- `tests/ballistics.test.ts`：重力下落、风向偏移、力度射程、同输入逐点一致、不越界。
- `tests/ai.test.ts`：困难档命中率、难度误差排序、自伤保护、求解耗时、反向瞄准。
- `tests/characters.test.ts`：角色 id 唯一、未知 id 回落、AI 不与自己同角色、选择带入对局、重开保留选择、同种子可复现。
- `tests/match.test.ts`：回合交替、蓄力发射、角度夹紧、移动预算、AI 完整出手、血量归零判负、重开复位、每回合重掷风、暂停冻结。
- `tests/integration.headless.test.ts`：无头装配下自动打完整局，断言会掉血、会结束、有胜者。

另有一份手工验收清单（见下）。`scripts/shoot.mjs` 与 `scripts/probe.mjs` 是开发期的
Chrome DevTools Protocol 截图/探针工具，不参与构建，可按需删除。

---

## 已知限制

- 两张地图、两种美术风格（草原 / 科幻黑），没有换肤系统。
- 「几何空间」的 AI 求解只算地形不算中部障碍物：障碍恰好挡在弹道上时会被弹开，**对双方一视同仁**，不针对 AI 作弊；想要更稳的手感可以把 `obstacles.maxActive` 调成 1 或把 `minGapMs` 拉大。
- 中部障碍只在几何空间启用，且不做地形破坏（虚空本来就没有地面）。
- 无联网对战、无排行榜、无存档；刷新页面即重开（角色/地图选择会记住）。
- 地形破坏是**可选开关**，默认关闭（`terrain.destruction.enabled`）。开启后炮弹落地会挖坑并重建受影响的碰撞分段；视觉与物理仍来自同一份高度图，但坑边缘会有轻微锯齿。
- 触屏不支持双指缩放；竖屏时相机会自动把双方纳入画面，角色会显得较小，横屏体验更好。
- 物理求解器在不同设备上不保证位级一致；只承诺「同一台设备、同一输入、同一轨迹」。
- 回合时限默认 35 秒且不可在界面里关闭（改 `turn.timeLimitMs` 即可）。
- 新手引导只有开始页的一屏说明，没有分步教学。

---

## 素材与许可

- 代码：[MIT](LICENSE)。
- 美术：
  - 三个原画立绘 `src/assets/characters/*.webp` 为本项目自备角色图（三视图裁正面 + 白底抠图 + 缩放），不来自第三方素材库。
  - 其余角色、地形、特效都是 `src/render/` 里的 Canvas 2D 程序化绘制，无位图素材。
- 音效：由 `src/audio/sfx.ts` 用 WebAudio 实时合成，无音频文件。
- 如需更强的打击感，可按 [`public/THIRD_PARTY.md`](public/THIRD_PARTY.md) 的说明放入 **CC0** 音效文件并登记来源；文件缺失时会自动回落到合成音。

> 本项目为学习用途的非官方同人作品，不商业化，与《弹弹堂》及其开发商/发行商无任何关联。

---

## 验收自检

| 验收项 | 实现方式 |
| --- | --- |
| 完整打完一局并能击败 AI | `tests/integration.headless.test.ts` 无头跑完整局；实机由求解器代打验证 |
| 重力下落、风力改变水平轨迹 | `physics.gravity` + 游戏逻辑逐帧施加风力；`tests/ballistics.test.ts` 断言风向偏移 |
| 同角度同力度轨迹一致 | 固定步长 + 种子随机 + 确定性积分；测试逐点比对 |
| 撞地形反弹/减速/停止 | Matter 碰撞 + 弹性/摩擦 + 滚动阻尼；静止判定 240ms |
| 命中扣血与受击反馈 | 直击按冲击速度算伤害 + 落地爆炸溅射；定格 70ms、屏幕震动、火花粒子、飘字、击退、音效 |
| 新增「几何空间」地图 | 双平台 + 中部虚空 + 空气墙（只挡角色）；`tests/geometry.test.ts` 断言角色被拦、炮弹穿墙 |
| 中部随机空心几何障碍 | 圆环/3–6 边形，放大→停留→缩小→消失；解析描边碰撞，环中间可穿过；撞到有粒子、音效、震屏 |
| 开始/重开/胜负提示 | 开始页（含角色、地图、难度）、暂停页、结算页；`R` 键与 `⟳` 随时重开 |
| 桌面与手机可玩 | 键盘 + 指针拖拽 + 大号触屏按钮；竖屏相机自动框住双方；DPR / 粒子 / 物理迭代按设备分档 |
| GitHub Pages 子路径无 404 | `base: '/bollbolltang/'`，资源全部走构建期注入的基路径；工作流 `pages: write` + `id-token: write` |

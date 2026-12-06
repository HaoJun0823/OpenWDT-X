# VERA20K 集成笔记：随机地图生成器参数与桥接契约

> 面向对象：在 VERA20K 上游仓库工作的 AI / 开发者。你看不到 OpenWDT-X 的本地代码，
> 所以这里把「我们怎么调用 VERA20K、用了哪些地图参数、踩过哪些坑」集中记下来。
>
> 事实边界：本文记录的是**已核对过的源码契约与本机实测结果**。未做真实图形对局的长局验收，
> 凡涉及胜负结算、AI 行为的结论都只是设计意图，不当作已验证事实。
>
> 核对时间：2026-12-06。VERA20K 侧依据 `E:/Projects/vera20k` 工作副本的
> `docs/spawn.md`、`docs/random-map-extras.md`、`src/map/rmg/options.rs`、
> `docs/wasm-modules/guide.md`；OpenWDT-X 侧依据 `packages/adapters/vera20k/`。

---

## 1. 三层职责与权威边界

OpenWDT-X 是战略战役层（Node.js），VERA20K 是战术模拟层。两者之间只有进程层桥接，
**没有源码级耦合**：不 fork、不修改 VERA20K 源码，也不在 VERA 里硬编码 OpenWDT-X 的业务字段。

```
战略层 (OpenWDT-X)  ── 生成 SED / spawn.ini / mod 目录 ──▶  进程层 (Node child_process)
                    ◀── spawn_result.json + 退出码 ────────   进程层
                                                          │
                                                          ▼
                                                  VERA20K (-SPAWN)
```

权威边界很重要：**战果只由 `-SPAWN` 结束后产生的 `spawn_result.json` 与进程退出码决定**，
wasm 模块只能提供展示证据和规则内动作，不能把战果 POST 给外部系统。

进程层调用链（每一步都要求 stdout 是单行 JSON、退出码 0）：

1. `vera20k --probe --version`：拿 `version` 与 `build_identity`。
2. `vera20k --probe [--ra2-dir <dir>] [--no-mod] [--ares Off]`：拿 `rules_digest`、
   `countries`、`colors`、`game_modes`、`generate_map`、`max_start_waypoints`。
3. `vera20k --generate-map --sed <file> --output <map> [--no-mod]`：生成地图并回报
   `sha256` / `byte_length` / `seed` / `players`。
4. `vera20k -SPAWN --no-mod`：在每局独立目录里起对局，结束后读 `spawn_result.json`。

战果映射（严格配对，不能只信 JSON）：`won:10`、`lost:11`、`draw:12`、`quit:0`、
`failed:1`、`disconnected:13`。`failed` 且 `frames=0`、`duration_seconds=0` 视为技术性拒绝，
不折算成失败；`quit` 在已提交启动之后也按失败处理。

---

## 2. 随机地图生成器参数（重点）

### 2.1 我们实际写出的 `.SED`

桥接器生成的 `battle.sed` 是固定骨架，只有 `NumPlayers`、`Seed` 和可选的 Advanced 滑块会变：

```ini
[RandomMap]
Width=1
Height=1
NumPlayers=2            ; 2 或 3（1 人 + 1 敌 AI，或再加 1 盟友 AI）
Seed=1234               ; 战略层 32 位 seed 的低 16 位：seed & 0xFFFF
MapType=1               ; continent
Theater=0               ; temperate
VeraFair=yes            ; Fair Starts：起点分散且矿区/建筑空间均衡
VeraCivilians=63        ; 仅 >0 时写出，见 2.3
VeraTechBuildings=64
...
```

上游约束（来自 `docs/spawn.md` 与 `options.rs`）：

| 键 | 取值 / 说明 |
| --- | --- |
| `Width` / `Height` | 相同值；0..3 = Small..Very Large，4..7 = 160/250/350/500 格。我们固定 1。 |
| `NumPlayers` | 2..120（>30 只能离线）；我们只支持 2/3。 |
| `Seed` | 0..65535，必填；`normalize()` 会把 -1 夹到 0。 |
| `MapType` | 0 群岛、1 大陆、2 队伍大陆、3 内陆、4 山地。我们固定 1。 |
| `Theater` | 0 温带、1 雪地。**其他剧场、`VeraUrban=yes`、Extras 都被 `--generate-map` 拒绝**。 |
| `VeraFair` | `yes` 开启 Fair Starts；这是被接受的 VERA 扩展。 |
| 其他原生滑块 | `Ruggedness`、`WaterAmount`、`Tiberium`、`TiberiumLayout`、`Vegetation`、`Resources`、`Time`、`Accessibility`、`RegionSize` 可写；我们目前不用。 |

**关键边界**：`--generate-map` 明确拒绝 `VeraUrban` 与所有 Extras（`VeraOreVariant`、
`VeraMood`、`VeraRoads` 等），但接受六个 Advanced 滑块。所以城市建筑与人口密度只能通过
Advanced 滑块间接表达，不能直接要求生成器画出城市街区。

### 2.2 六个 Advanced 滑块的权威语义

全部 0..100，默认 0；**只在 >0 时写入 SED，缺席等于原版行为**（`apply_sed` 读取时缺省为 0）。
注意 `civilian_amount=0` 在上游注释里意味着连原版城市街区的 foot traffic 都不生成——
所以桥接器从不写 `VeraCivilians=0`，而是直接省略该键，保留原版行为。

| SED 键 | 上游字段 | 语义（按上游文档） |
| --- | --- | --- |
| `VeraTechBuildings` | `tech_building_amount` | 中立科技建筑数量。0 = 原版随机数量；>0 时在 seed 原有布局基础上补足，最多约 40。 |
| `VeraDerelicts` | `derelict_amount` | 中立、无电源的废弃军事建筑（建造场/兵营/战车工厂/实验室），取自当前 Rules 的 `[AI]` 建造列表，放在远离起点的空地。 |
| `VeraDamage` | `damage_amount` | 随机损坏全图中立建筑；越高损坏越重，用于战场废墟感。与 War Damage Extra 重叠时取更严重者。 |
| `VeraCivilians` | `civilian_amount` | 平民步兵与平民车辆（`Civilian=yes` 或 `TechLevel=-1` 的公交/出租/卡车），全部 Neutral house。0 = 只保留原版城镇行人。 |
| `VeraAnimals` | `animal_amount` | Rules 中 `Name=Animal …` 的单位，水上专属类型（如 `MovementZone=Water` 的 Bront）会下水。 |
| `VeraWild` | `wild_amount` | **Neutral Defenders（中立防御者）**：玩家可建的步兵、坦克、海军以敌对中立单位出现；不是"野生动物"。类型由 Rules 的 `TechLevel>=0`、拥有者、建造前提和武器推导，故意不用 `AllowedToStartInMultiplayer` 过滤。 |

命名提醒：`VeraWild` 很容易被误读成动物密度；真正对应动物的是 `VeraAnimals`。

### 2.3 OpenWDT-X 的派生公式

战略层的每个地块有公开的游戏化 profile（**确定性游戏指数，不是现实人口普查数据**）：
`populationDensityIndex`、`prosperity`、`domain`。桥接器按下面的公式派生滑块：

```
pop  = clamp(populationDensityIndex, 0..100)
pros = clamp(prosperity, 0..100)

VeraTechBuildings = round(pros * 0.8)
VeraCivilians     = round(pop * 0.7)
VeraWild          = round(pop * pros / 100 * 0.5)
VeraDerelicts     = round((100 - pros) * 0.4)
VeraDamage        = round((100 - pros) * 0.25)
VeraAnimals       = round((100 - pop) * 0.35)
```

只写结果 >0 的键；`domain === 'water'` 或 `populationDensityIndex <= 0` 时返回 `null`，
SED 完全保持原版骨架。地块不在共享 atlas 里时也是 best-effort 回退，不阻断开局。

实测样例（已由 `tests/random-map-sliders.test.mjs` 固定）：

| profile | 写出的滑块 |
| --- | --- |
| pop=90, pros=80 | Civilians=63, TechBuildings=64, Wild=36, Derelicts=8, Damage=5, Animals=4 |
| pop=10, pros=5 | Derelicts=38, Damage=24, Animals=31, Civilians=7, TechBuildings=4（无 `VeraWild`） |
| pop=1000, pros=-20 | 夹取后 Civilians=70，其余为 0 的键全部省略 |

设计意图：人口密集且繁荣的地块有平民与守卫；贫困地块多废墟、战损和野生动物；
水域/无人地块保留原版生成器。这里没有"现实主权含义"，自然地理划分只用于游戏内容。

### 2.4 生成后的校验（不要省）

`--generate-map` 的 JSON 回报必须逐项核对：

- 读回输出文件重新算 SHA-256，必须等于 `generated.sha256`；
- `byte_length` 一致；
- `generated.seed === (战略 seed & 0xFFFF)`；
- `generated.players === 参战座位数`；
- 文件大小上限 64 MiB。

生成后再跑一次 `--probe --map <file>`，确认：

- `rules_digest` 与生成前一致（mod/设置没偷偷改变规则）；
- `map.source_sha256` 等于刚算出的文件摘要、`map.byte_length` 一致；
- `max_start_waypoints >= 座位数`。

然后把 `version / rulesDigest / mapDigest / seed / slots / gameSpeed / mod / regionId /
regionSliders` 写入每局 `request.json` manifest，作为战果归属与联机一致性的凭据。

---

## 3. `spawn.ini` 启动契约

`[Settings]` 相关键（0.4.5 起稳定）：

```ini
[Settings]
Name=Commander
PlayerCount=1                 ; 真人数
AIPlayers=1                   ; 1 或 2
IsSinglePlayer=No
SpecialHouseIsAlly=No
Scenario=spawnmap.ini
GameMode=1                    ; 必须与 probe 的 mode 1 digest 对应
Side=<0..9>
Color=<0..7>
Seed=<32 位有符号写入：seed|0>
ExpectedVersion=0.4.8:<64 hex network_build>
ExpectedRulesDigest=<64 hex>
ExpectedMapDigest=<64 hex>
Ares=Off
Credits=10000
UnitCount=0
TechLevel=10
GameSpeed=3
AIDifficulty=1
ShortGame=Yes
Bases=Yes
AlliesAllowed=No
Superweapons=No
Crates=No
```

座位表：Multi1 = 玩家，Multi2 = 敌 AI，Multi3 = 受邀盟友 AI（可选）。
`[HouseCountries] / [HouseColors] / [HouseHandicaps] / [SpawnLocations] / [HouseTeams]`
必须逐行独立校验，防止"看起来是 2v1、实际变成 1v1"：

- `SpawnLocations` 覆盖每个座位且起点互不相同（0/1/2）；
- `HouseTeams` 表达**初始固定队伍**（Multi1 与 Multi3 同队），`AlliesAllowed=No` 只禁止游戏中改联盟，
  两者含义不同，别混用；
- AI 座位的 `HouseHandicaps=1` 表示对 AI 启用 handicap（不是玩家让分）。

桥接器在启动前会**重新读取磁盘上的 `spawn.ini`**，核对 `launchDigest`、地图摘要和 mod
文件摘要，而不是只相信内存里的对象。

---

## 4. 版本策略：0.4.5+ 且身份自洽

上游的 `--probe --version` 输出：

```json
{"version":"0.4.8:<network build>","build_identity":{"package_version":"0.4.8","network_build":"<sha-256>","commit":null,...}}
```

我们不再把版本写死为 0.4.5，改为：

- `package_version` 是合法 `major.minor.patch` 且 `>= 0.4.5`；
- `network_build` 是 64 位小写十六进制；
- `version === package_version + ":" + network_build`（拒绝签名与身份不自洽的构建）。

理由：`--probe` / `--generate-map` / `-SPAWN` 的启动契约从 0.4.5 起基本不变；上游发新版时
不应要求我们逐个跟进。如果哪天契约真的变了，我们会提高这个下限并更新本报告。

---

## 5. 踩过的坑：全局 VERA.INI 不能共享

**结论：`config.toml` 的 `settings_dir` 必须留在每局独立目录，即 `settings_dir = "."`。**

我们曾尝试固定使用 `%APPDATA%/VERA20k/VERA.INI`，结果游戏窗口闪退。原因是：

- 那个全局 INI 里的 `OriginalAI=yes` / `BuildingProductionQueue=yes` 会被 VERA 计入
  **运行时 `rules_digest`**；
- 但 `--probe` 在同一目录下读不到这些变化，报告的是 stock digest；
- `-SPAWN` 时 `ExpectedRulesDigest` 与实际 digest 不符，失败原因 `rules_mismatch`。

实测摘要差异：`aaae2203…`（probe）vs `456594de…`（真实启动）。回退到
`settings_dir = "."` 后恢复正常。每局隔离同时保证可复现性与联机一致性。

同理，桥接器会过滤掉所有 `VERA20K_*` 环境变量，避免上游的测试自动化/隐藏窗口开关泄漏到正式对局。

---

## 6. wasm mod 能做什么、不能做什么

依据 `docs/wasm-modules/guide.md`：

- `rules.wasm` 在每位玩家的机器上同步运行，可通过规则内动作改游戏（伤害、造单位、给钱、
  写属性、下命令、触发任务），可拦截决策（`ProductionAllowed`、`Defeat` 等），
  可在 `on_rules` 时改 INI 规则；
- `ui.wasm` 只在本地每帧运行，加按钮/文本/图片/进度条、移动镜头、播放音效、注册热键，
  可向 `rules.wasm` 发请求，由后者校验；
- **沙箱里没有文件、没有网络、没有时钟**。所以 wasm **不能**把战果 POST 回 OpenWDT-X，
  也不能读取浏览器外的文件；跨进程结果回传只能靠 `-SPAWN` 的 `spawn_result.json`；
- 客户端消息上限 96 字节，每玩家每帧 2 条、15 帧内 16 条；
- 预算：mod 默认 500,000 操作/帧，map 默认 100,000，最低 20,000；决策 20,000，
  启动类回调 5,000,000；
- 联机时所有玩家运行**同一份 wasm 字节**，内存一致性每帧检查 1/15；
  玩法差异只能来自共享的、经摘要绑定的 mod 字节与地图/剧本数据，不能来自玩家本地不同的 wasm。

对项目的直接推论：天赋树、卡片、胜负加分这类功能，代码放**一份共享 mod 包**，
每局差异（玩家绑定了什么天赋、地图目标是什么）放**地图 manifest 数据**，随地图摘要分发。
这样未来联机时不同玩家看到的是同一个 mod 行为，而不是各自本地不同的 wasm。

---

## 7. 给上游的提示与未闭合项

- 若上游改动 `VeraTechBuildings` 等六个 SED 键名或 0 值语义，请知会；我们会同步派生公式。
- 若 `--generate-map` 将来接受 `VeraUrban` / Extras，我们可以把"城市街区/道路/战损"直接
  交给生成器，而不必用滑块间接表达。
- `VeraWild` 的名字建议在未来文档里继续明确标注为 Neutral Defenders，避免集成方误读。
- 未验收：完整图形对局中的胜负触发、AI 实际行为、长期平衡。本文所有"设计意图"都不等于实机验收。

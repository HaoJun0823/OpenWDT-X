# 启动器命令行参考（vera20k.exe）

面向外部启动器：每条命令的语法、参数、输出与退出码。所有内容来自源码，方括号里的路径是权威出处。英文原版契约见 [spawn.md](spawn.md)；本文是启动器视角的速查与补全。

适用版本：`vera20k` 0.4.4（`Cargo.toml`）。用 `vera20k --version` 核对实际构建，而不是假定本文的版本号。

---

## 0. 总览：参数是怎么分派的

`main.rs` 按固定顺序检查，命中即退出，其余交 `entry::run`：

1. `util::ra2_launch::configure` —— 先扫 `-ra2`，在任何配置加载前记录 RA2 模式。
2. `try_replay_verify` / `try_game_data_check` / `try_language_check` / `try_version` / `try_probe` / `try_generate_map` —— 无头命令，各打印一行 JSON（语言检查除外）后退出。
3. 进入窗口流程：`app::mods::take_switch` 取走 `--mod` / `--no-mod`，`frontend::launch::parse_launch_args` 决定启动模式。

关键含义：**无头命令必须作为第一参数**（`--version` 等由 `args.next()` 严格匹配首项）；`--mod` / `--no-mod` 可以出现在任意位置，会被先摘出来。

参数解析有两个特点，写启动器时要注意：

- 零售开关**大小写不敏感**（原生把参数大写后比较），且部分是**子串匹配**（`-CD`、`-SPEEDCONTROL` 等）。
- 无头命令和输出路径里的值**不经过**零售开关表，例如输出目录含 `-CD` 不会被吃掉。

出处：`src/main.rs`、`src/entry.rs`、`src/app/frontend/launch.rs`、`src/app/frontend/startup_options.rs`。

---

## 1. 无头命令（启动器主力）

这些命令不开窗口、不初始化音频/网络/用户配置，打印一行 JSON 到 stdout，成功退出码 0，失败非 0 且原因在 stderr。

### 1.1 `vera20k --version`

```sh
vera20k --version
vera20k --probe --version     # 兼容老构建：老构建对 --probe 报错而不是开窗口
```

无参数（多余参数会报错）。输出：

```json
{"version":"0.4.4:<network-build>","build_identity":{"package_version":"0.4.4","network_build":"<sha-256>","phobos":false,"npatch":true,"verax":false,"target":"windows","commit":null}}
```

- `version`：`package_version:network_build`，是联机握手的协议版本，`ExpectedVersion` 就填它。
- `build_identity`：仅展示用（`phobos` / `npatch` / `verax` / `target` / `commit`），**不**参与能否同玩的判定。

实测（本机 debug 构建）：`--version` 与 `--probe --version` 输出一致，退出码 0。

出处：`src/app/frontend/launch.rs` 的 `try_version` / `try_probe`、`src/app/spawn_probe.rs` 的 `version_report`。

### 1.2 `vera20k --probe` —— 兼容性探测

```sh
vera20k --probe [--ra2-dir <dir>] [--map <map-file>] [--mod <folder> | --no-mod] [--ares Auto|On|Off]
```

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `--ra2-dir <dir>` | 路径 | `config.toml` 的 `[paths] ra2_dir` | 零售游戏目录；与 map 搭配时决定 INI 根 |
| `--map <file>` | 路径 / 逻辑名 | 无 | 要探测的地图 |
| `--mod <folder>` | 文件夹名 | `config.toml` 的 `[paths] mod` | 指定 Mods 下的 mod |
| `--no-mod` | 开关 | — | 忽略 config.toml 的 mod，玩原版 |
| `--ares Auto\|On\|Off` | 枚举 | VERA.INI 的值 | **关键**：probe 不读 spawn.ini，所以要写入 `[Settings] Ares=` 时必须用同一个值来 probe |

约束：`--ra2-dir` / `--map` 各只能给一次；`--mod` 与 `--no-mod` 只能给其一；`--ares` 值接受 `Auto` / `On`（或 `Yes` `True` `1`）/ `Off`（或 `No` `False` `0`），任何大小写。

输出字段（`ProbeReport`）：

| 字段 | 用途 |
| --- | --- |
| `version` | 填 `spawn.ini [Settings] ExpectedVersion` |
| `rules_digest` | 填 `ExpectedRulesDigest`；默认 Skirmish 模式（优先 id 1）的规则摘要 |
| `rules_parts` | 摘要的分项，用于向用户解释差异（文件、段落、设置） |
| `game_modes[]` | 每个 `GameMode` id 的 `rules_digest`；**选了别的模式要用对应行**，不是顶层那个 |
| `map.file` / `map.byte_length` / `map.source_sha256` / `map.effective_digest` | `source_sha256` 填 `ExpectedMapDigest`（物理字节的 SHA-256） |
| `max_start_waypoints` | 地图可用的起始点数量上限 |
| `countries[]` | `index`（填 `Side=`）、`name`、`label`（界面文字）、`side`、`selectable` |
| `colors[]` | `index`（填 `Color=`）、`name` |
| `campaigns[]` | 可启动的战役：`id`、`scenario`、`name`、`description`、`debug_only`、`missions[]` |
| `generate_map` | 本构建是否支持 `--generate-map`；用它判断而不是直接调用 |
| `max_offline_houses` | 一人无 relay 时最多席位（120），其余启动最多 30 |
| `shared_starts` | 是否支持多人共享一个 `[SpawnLocations]` 起点 |

启动器的标准流程：在**每个玩家目录**里跑一次 `--probe`，比对 `version`、`rules_digest`、地图 `source_sha256`；不同就把对应 Expected 值写进各自的 spawn.ini，让游戏在开局前拒绝。

出处：`src/app/frontend/launch.rs` 的 `try_probe` / `parse_probe_args`、`src/app/spawn_probe.rs` 的 `ProbeReport`、`docs/spawn.md` "Probe"、"Rules parts"。

### 1.3 `vera20k --generate-map` —— 随机地图

```sh
vera20k --generate-map (--code <VR1-…> | --sed <file>) --output <map-file> [--mod <folder> | --no-mod]
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `--code <VR1-…>` | 字符串 | 二选一 | 分享码，大小写均可 |
| `--sed <file>` | 路径 | 二选一 | UTF-8 的 `.SED` 文件，含 `[RandomMap]` 段 |
| `--output <map-file>` | 路径 | 是 | 输出地图；先写临时文件再原子替换 |
| `--mod` / `--no-mod` | — | 否 | Mod 会改变地图字节，联机房间应统一 `--no-mod` |

`--code` 与 `--sed` 只能给一个；重复任一参数报错。输出：

```json
{"code":"VR1-…","sha256":"<64 位小写 hex>","byte_length":123456,"seed":4242,"players":2}
```

`sha256` 是生成文件的摘要，应作为该房间的 `ExpectedMapDigest`。生成是确定性的：同输入、同构建、同游戏文件，在 Windows/macOS/Linux/浏览器得到相同字节；不同 VERA 版本可能不同，所以要靠摘要核对。

`.SED` 的 `[RandomMap]` 键（超出范围会被夹取）：

| 键 | 值 |
| --- | --- |
| `Width`、`Height` | 两者须相同：0–3 = 小到大；4–7 = 160/250/350/500 格 |
| `NumPlayers` | 2–120（超过 30 只能离线玩） |
| `Seed` | 0–65535，必填 |
| `MapType` | 0 群岛、1 大陆、2 队伍大陆、3 内陆、4 山地 |
| `Theater` | 0 温带、1 雪地 |
| `VeraFair` | `yes` = 公平起点 |
| `Ruggedness`、`WaterAmount`、`Tiberium`、`TiberiumLayout`、`Vegetation`、`Resources`、`Time`、`Accessibility`、`RegionSize` | 可选，对应对话框滑块 |

其他剧院、`VeraUrban`、Extras 以及放不下所有玩家的地图会被拒绝；默认模式禁止随机地图时会报出模式 id 并拒绝。

出处：`src/app/frontend/launch.rs` 的 `try_generate_map` / `parse_generate_map_args`、`src/app/random_map_file.rs`、`docs/spawn.md` "Random maps"。

### 1.4 `vera20k --replay-verify`

```sh
vera20k --replay-verify <replay.json> --ra2-dir <retail-directory>
```

严格顺序：`<replay>` 后必须紧跟 `--ra2-dir <dir>`，不接受额外参数。打印一行 JSON 回执，退出 0。只读打开零售文件。地图会在回放文件所在目录及其上一级按回放记录的 SHA-256 查找。

出处：`src/app/frontend/launch.rs` 的 `try_replay_verify`。

### 1.5 `vera20k --check-game-data`

```sh
vera20k --check-game-data <game-dir> <report-dir>
```

安装器在正式启动前检查游戏目录，把报告写到 `report-dir`。恰好两个位置参数。

出处：`src/app/frontend/launch.rs` 的 `try_game_data_check`、`src/app/game_data_check.rs`。

### 1.6 `vera20k --check-language`

```sh
vera20k --check-language <vera20k.<tag>.ini>
```

检查语言文件缺失/错误。**输出是文本报告，不是 JSON**；完整退出 0，否则 1。恰好一个文件参数。

出处：`src/app/frontend/launch.rs` 的 `try_language_check`、`src/i18n/check.rs`。

### 1.7 `vera20k --replay` —— 带画面回放

```sh
vera20k --replay <replay.json> --ra2-dir <retail-directory> [--replay-capture <new.png>]
```

`--replay` 必须是第一参数，`--ra2-dir` 紧跟回放路径。`--replay-capture` 的 PNG 必须是绝对路径、扩展名 `.png`、父目录已存在、不在源码 checkout 内（父级不能有 `.git`）、且 `.png` 与同名 `.json` 都不存在。会用正常渲染器打开窗口播放。

出处：`src/app/frontend/launch.rs` 的 `parse_replay_args`。

### 1.8 `vera20k --replay-video`（仅 `video` feature 构建）

```sh
vera20k --replay-video --replay <replay.json> --ra2-dir <retail-directory> --out <new.mp4> \
  [--width <px>] [--height <px>] [--every <ticks>] [--max-ticks <n>] [--ffmpeg <program>] \
  [--full-map] [--hide-ui] [--hide-cursor]
```

| 参数 | 默认 | 约束 |
| --- | --- | --- |
| `--width` / `--height` | 1920 / 1080 | 1–8192，且必须是偶数（yuv420p） |
| `--every` | 3 | 1–1000，且必须整除回放的 tick 率 |
| `--ffmpeg` | `ffmpeg` | 程序名，非空 |
| `--max-ticks` | 无 | 正整数 |
| `--out` | 必填 | 绝对 `.mp4` 路径、不存在、不在源码 checkout 内 |

常规发布构建不含此功能（`Cargo.toml` 的 `video` feature）。

出处：`src/app/frontend/launch.rs` 的 `parse_replay_video_args`。

---

## 2. 零售启动开关（交互启动 / `-SPAWN` 共用）

这些来自 gamemd.exe 的 `Parse_Command_Line`，只要能启动原版就不会让 VERA 启动失败。大小写不敏感。

| 开关 | 匹配 | 效果 |
| --- | --- | --- |
| `-CD` | 子串 | 使用通配媒体归档分支（`prefix-CDsuffix` 也算） |
| `-WIN` | 整词 | 接收但无实际效果（全屏是 Options 页选项） |
| `-NOAUDIO` | 整词 | 关闭音乐与音效输出 |
| `-ra2` | 整词 | 原版 RA2 模式（非 md INI 根；也可由 VERA.INI `[VERA] RA2Mode=yes` 决定） |
| `-<W>X<H>`，如 `-1024X768` | `sscanf` 形状 | 解析屏幕尺寸但当前不改变窗口大小；`-480`、`-16` 只设宽度 |
| `-X` / `-XQQQ` | 前缀 | 后面全是 `Q` = 静音 Theme 与 EVA；`-X` 后跟任何非 Q 字符 → 打印 `***FATAL***…` 并退出 1 |
| `-SPEEDCONTROL` | 子串 | **战役速度控制**：设置 `campaign_speed_control`，让战役中的速度控件可用；对应原生 `0xA8EDDC`。不是设置速度数值 |
| `/?` `-?` `-H` `/h` | 整词 | 打印帮助，退出码 1 |

仅接收、当前无效果：`-JABBER`、`-STR`、`-NOSTR`、`-RECORD`、`-PLAY`、`-O`、`-DESTNET`、`-SOCKET`、`-MPDEBUG`、`-DROP=`、`-DLINK1`、`-NETGEAR`、`-NOROUTER`、`-STEALTH`、`-MESSAGES`、`-ATTRACT`。

另外有一个原生隐藏开关（哈希 `0xD95C68A2`，控制 `[Intro] Play=`）名字未知，未移植。

出处：`src/app/frontend/startup_options.rs` 的 `SUBSTRING_SWITCHES` / `classify` / `usage_text`。运行时 `vera20k -h` 可看到实际帮助文本。

---

## 3. `vera20k -SPAWN` —— 安排对局

### 3.1 命令行

```sh
vera20k -SPAWN
```

- `-SPAWN` **不能**与其它启动模式或未知参数组合：consume 掉零售开关后，参数列表必须恰好只剩一个 `-SPAWN`，否则报错。
- 从**当前工作目录**的 `spawn.ini` 读取配置（所以启动器要把每个玩家放进各自目录，并 `cd` 进去）。
- 游戏目录来自该目录的 `config.toml` `[paths] ra2_dir`；mod 来自 `[paths] mod`，可被 `--mod` / `--no-mod` 覆盖；Ares 设置来自 spawn.ini 的 `[Settings] Ares=`（详见 `docs/ares.md`）。
- 结局写到 `spawn_result.json`，进程退出码见第 3.5 节。
- 仅 `-SPAWN` 启动认环境变量 `VERA20K_SPAWN_HIDDEN_WINDOW=1`：窗口不可见（自动化用，见 `tools/spawn/README.md`）。

### 3.2 `spawn.ini` 的 `[Settings]` 段

字段类型：`integer` 整数；`ranged(key, default, min, max)` 带默认与范围；`boolean(key, default)` 接受 `yes/no`、`true/false`、`1/0`；`text` 字符串；长度上限见括号。

| 键 | 类型 / 默认 | 说明 |
| --- | --- | --- |
| `PlayerCount` | ranged 1，1–30 | 人类玩家数；多人 = `PlayerCount > 1` 或存在 `[Relay]` |
| `GameSpeed` | integer 0 | 必须是可选速度：`0..=6` 或 `8`（VERA 的 90 tick 预设，`GAME_SPEED_90_TPS`） |
| `Seed` | integer，可选 | 多人**必填**；所有参与者必须用同一个 |
| `Scenario` | text，默认 `spawnmap.ini` | 地图逻辑名，文件必须在 spawn.ini 同目录；上限 260 |
| `GameMode` | integer，默认 1 | `MPModesMD.ini` 行 id；联机仅用 stock 行，单人战役可用已加载的 mod 行 |
| `ExpectedVersion` | text，可选 | 填 probe 的 `version`；不符则开局前拒绝 |
| `ExpectedRulesDigest` | 64 hex，可选 | 填 probe 的 `rules_digest`；不符则报 `rules_mismatch` |
| `ExpectedMapDigest` | 64 hex，可选 | 填 probe 的 `map.source_sha256`；不符则开局前拒绝 |
| `Ares` | Auto / On / Off，默认走 VERA.INI | 未知值按 Auto 处理并警告 |
| `AIPlayers` | ranged 0，0–(席位上限−PlayerCount) | AI 数量；要与 `[HouseHandicaps]` 激活条目数一致 |
| `Credits` | ranged 10000，0–i32::MAX | 初始资金 |
| `UnitCount` | ranged 0，0–i32::MAX | 初始单位数 |
| `TechLevel` | ranged 10，0–10 | 科技等级 |
| `AIDifficulty` | ranged 1，0–2 | 默认 AI 难度；0 困难 / 1 普通 / 2 简单 |
| `ShortGame` | boolean false | 无建筑即出局 |
| `Bases` | boolean true | 基地 |
| `BridgeDestroy` | boolean true | 桥可摧毁 |
| `Superweapons` | boolean true | 超级武器 |
| `BuildOffAlly` | boolean false | 可攻击盟友建筑 |
| `Crates` | boolean false | 箱子 |
| `MCVRedeploy` | boolean true | MCV 再部署 |
| `FogOfWar` | boolean false | 战争迷雾 |
| `MultiEngineer` | boolean false | 多工程师 |
| `HarvesterTruce` | boolean false | 采矿车休战 |
| `AlliesAllowed` | boolean false | 允许结盟 |
| `Port` | ranged，默认 LAN 端口，1–65535 | direct 模式下本机 UDP 端口 |
| `IsSinglePlayer` | boolean false | 战役启动；此时不能有 relay、ExpectedRulesDigest、ExpectedMapDigest |
| `DifficultyModeHuman` | ranged 1，0–2 | 战役人类难度 |
| `DifficultyModeComputer` | ranged 1，0–2 | 必须等于 `2 - DifficultyModeHuman` |
| `CampaignID` | integer −1 | 战役 id |
| `Side` | ranged 0，0–1（Ares 时 0–255） | 战役阵营 |

**明确不支持**，写了会报错（`IsSpectator` 是 `[Settings]` 段的总开关；按席位设置的观察者见 3.3 节的 `[IsSpectator]` 段）：`Ra2Mode=yes`、`ForceMultiplayer=yes`、`IsSpectator=yes`、`LoadSaveGame=yes`、`ReadMissionSection=yes`、`SpecialHouseIsAlly=yes`。战役模式也不允许 `ExpectedRulesDigest` / `ExpectedMapDigest`。

### 3.3 玩家与 AI 段

席位编号 `MultiN` 从 1 开始；人类 1..PlayerCount，AI 从 `PlayerCount+1` 起。

| 段 | 键 | 说明 |
| --- | --- | --- |
| `[Settings]`（人类 1） / `[OtherK]`（K=1..PlayerCount−1） | `Name` | 多人必填，上限 512；大小写不重复；单人默认 `Player` |
| 同上 | `Side` | 国家数组下标（probe 的 `countries[].index`）；−1 = 随机；非 Ares 上限 9，Ares 时 0–65535 |
| 同上 | `Color` | 颜色优先级（probe 的 `colors[].index`）；−1 = 随机；8 是观察者色，玩家不可用 |
| 同上 | `SourceIndex` | 多人必填，0..PlayerCount−1，每个玩家唯一；单人固定 0 |
| 同上 | `Ip`、`Port` | direct 模式下 `[OtherK]` 的对端 IPv4 与端口 |
| `[SpawnLocations]` | `MultiN` | −2 = 自动；0..席位上限−1 = 指定起点；多人网络上限 29，离线上限 119。共享起点只在支持的模式且多人同意时允许 |
| `[IsSpectator]` | `MultiN` | `yes` = 观察者；无国家/颜色/起点/队伍；仅多人 |
| `[HouseHandicaps]` | `MultiN` | AI 难度：−1 = 无 AI，0 困难 / 1 普通 / 2 简单；激活条目数须等于 `AIPlayers` |
| `[HouseCountries]` | `MultiN` | AI 国家下标 |
| `[HouseColors]` | `MultiN` | AI 颜色优先级 |
| `[HouseTeams]` | `MultiN` | VERA 写法：相同的队伍号即同队，0..席位上限−1；不能与 `[MultiN_Alliances]` 同时用 |
| `[MultiN_Alliances]` | `HouseAllyOne`…`HouseAllyEight` | Spawner 旧写法，仅 1–8 号席位；必须对称且不重叠 |
| `[HandicapDifficulty]`、`[CreditsFactor]` | `MultiN` | 不支持：必须分别为 −1 / 1.0 |

多人启动要求至少两个参与席位（人类 + AI）；1–8 号玩家的 `Color` 不能重复（超过 8 个由启动器自行保证不重复）。

### 3.4 联机传输：`[Relay]` 与 direct

存在 `[Relay]` 段即为 relay 启动（`PlayerCount=1` 也算多人）。字段：

| 键 | 说明 |
| --- | --- |
| `Address` | `IPv4:port` |
| `MatchId`、`PlayerId` | 比赛/玩家 UUID 字符串 |
| `Ticket` | base64url 票据；观战票据会让本局成为 watcher |
| `PacketKey`、`PayloadKey`、`OrderingCertificate` | 授权与时钟；证书里的源掩码必须等于 `(1 << PlayerCount) - 1`，其 tick 率决定本局 GameSpeed |
| `ServiceUrl` | HTTPS origin（开发可用 loopback HTTP），末尾斜杠会被去掉 |
| `Token` | 仅可见 ASCII，用于续期轮询 |
| `GatewayUrl` | 可选，WSS origin（开发可用 loopback WS），浏览器版用 |
| `Federation` | 可选，多区域 relay |
| `AdmissionTimeout` | ranged 默认 30，30–180 秒 |
| `ResumePings` / `ResumeCursor` | 可选，重连用；`ResumePings` 逗号分隔整数，个数须等于 `PlayerCount`；`ResumeCursor` 为 u64 |

观战票据：`[Relay]` 不能同时有 `Federation`、`ResumePings`、`ResumeCursor`；观战者结果恒为 `quit`，无 `source_index`。

无 `[Relay]` 时为 direct UDP：各玩家用 `[Settings] Port` 监听，`[OtherK] Ip` + `Port` 给出对端；所有参与者须在约 29 秒内陆续启动（LAN 租约）。

### 3.5 结果与退出码

游戏在 spawn.ini 同目录原子写 `spawn_result.json`（启动器不会读到半截文件）：

```json
{"result":"quit","exit_code":0,"mode":"direct","match_id":null,"source_index":0,
 "frames":781,"duration_seconds":30.0,"opponents_left":true,"reason":null}
```

字段：

| 字段 | 说明 |
| --- | --- |
| `result` | `won` / `lost` / `draw` / `disconnected` / `quit` / `failed` |
| `exit_code` | `quit` 0、`failed` 1、`won` 10、`lost` 11、`draw` 12、`disconnected` 13（进程退出码相同） |
| `mode` | 启动模式：`single` / `relay` / `direct` |
| `match_id` | 仅 relay |
| `source_index` | 仅多人；观战者无 |
| `watch` | 仅观战者为 `true`，其余不出现 |
| `frames`、`duration_seconds`、`opponents_left` | 对局统计 |
| `reason` | `failed` 时的原因 |
| `failure` | `rules_mismatch` 时出现 |
| `rules_parts` | 与 `failure` 同时出现，说明本地规则差异 |
| `network_quality`、`frame_cost` | relay 网络质量 / 测试开关下的帧成本 |

出处：`src/app/frontend/cncnet_spawn.rs`（`SpawnRequest::parse_with_modes`、`skirmish`、`transport` 等）、`src/app/cncnet.rs`（`ExternalLaunchReport`、退出码）、`tools/spawn/README.md`、`docs/spawn.md`。

### 3.6 标准启动流程（建议）

1. `vera20k --version` 确认版本；`vera20k --probe --map <file>` 得到 `version`、`rules_digest`、`map.source_sha256`、`countries`、`colors`。
2. 随机地图房间：先 `--generate-map` 生成文件并按输出填 `ExpectedMapDigest`，所有玩家用同一份。
3. 每个玩家目录写 `config.toml`（`[paths] ra2_dir`，可选 `[paths] mod`）和 `spawn.ini`，把 `Scenario` 地图文件放在同目录。
4. 填入 Expected 三个摘要、Ares 与共用 Seed；`cd` 到该目录后运行 `vera20k -SPAWN`。
5. 等进程退出，读 `spawn_result.json` 的 `result` / `exit_code` / `watch`。

可参考可运行范例：`tools/spawn/run.sh`（`direct` / `relay` 模式）、`tools/spawn/spawn-e2e.mjs`。

---

## 4. 辅助二进制（不是 `vera20k.exe` 的参数）

这些是独立可执行文件，启动器一般只在开发/诊断时用。

### 4.1 `autoplay-match` —— 无头自动对局

```sh
cargo run --bin autoplay-match -- --ra2-dir <install> [options]
```

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--ra2-dir <dir>` | `RA2_DIR` 环境变量 | 零售安装目录，必填 |
| `--map <file>` | `Death.mmx` | 地图 |
| `--seed <u32>` | `0x5eed` | 固定种子 |
| `--ticks <u64>` | 36000 | 模拟帧数 |
| `--progress <u64>` | 1800 | 进度输出间隔 |
| `--replay-out <file>` | 无 | 录制回放供 `autoplay-replay` 读取 |
| `--per-frame <n>` | 8 | 每帧允许的控制指令数 |
| `--opponent <name>` | russia | 电脑国家：america/russia/yuri/korea/iraq/france/germany/cuba/libya/britain |
| `--country <name>` | america | 本地国家（同上） |
| `--credits <n>` | 规则 Battle 默认 | 初始资金 |
| `--units <n>` | — | 初始单位数 |
| `--tech <n>` | — | 科技等级 |
| `--difficulty <n>` | normal | easy / normal / hard |
| `--speed <n>` | 1 | **游戏速度 0..=6**；会实际改变建造和步兵动作节奏，不只是显示 |
| `--dump <n>` | — | 打印前 n 帧的决策 |
| `--dump-teams <n>` | — | 打印原生队伍管线 |
| `--brain <name>` | — | `retail` 或 `v2` |
| `--team <n>` | 无 | 所有电脑同队 n；缺省为自由混战 |
| `--short-game` / `--super-weapons` / `--build-off-ally` / `--mcv-redeploy` / `--crates` | — | `yes` / `no`（也接受 true/false、1/0） |

出处：`autoplay/src/bin/match.rs` 的 `USAGE` / `parse_args`。

### 4.2 `autoplay-replay` —— 回放报告

```sh
autoplay-replay --ra2-dir <install> --replay <replay.json> [--map <file>] [--out <dir>] \
  [--house <name>] [--sample-seconds <s>] [--max-ticks <n>] [--max-orders <n>] \
  [--dump-type-table <path>] [--allow-rules-mismatch] [--verify-only] [--quiet]
```

默认在回放旁写 `<name>.report.json` 与 `<name>.report.md`。出处：`autoplay/src/bin/replay.rs` 的 `USAGE`。

### 4.3 `asset` —— 零售资源浏览器

```sh
asset <verb> [target] [options]
```

常用 verb：`ini-get`、`ini-type`、`ini-roots`、`ini-expand`、`campaign-check`、`find`、`ls`、`info`、`render`、`palette-for`、`archives`、`extract`、`export-picture`、`wasm-check`、`wasm-embed`、`wasm-extract`。输出 JSON，完整列表用 `asset --help`。出处：`src/asset_tools/args.rs` 的 `usage()`。

### 4.4 内部自动化参数（非启动器接口）

`--shell-capture <checkpoint> --width … --height … --output …`、`--tactical-capture <checkpoint> --profile … --contract … --output … [--ares …]`、`--map-picture <map> --sha256 <hex> --output <png> [--area view] [--max-size WxH] [--markers <json>]`。这些是截图/预览测试工具链，参数解析严格，拼写错误会报错而不是开窗口。出处：`src/app/diagnostics/shell_capture.rs`、`src/app/frontend/launch.rs`、`src/app/map_picture.rs`。

---

## 5. 常见坑

1. **无头命令必须是第一参数**：`vera20k -WIN --version` 不会触发 version。
2. **`--probe` 不读 spawn.ini**：写 `[Settings] Ares=` 时，probe 要用相同 `--ares` 值调用，否则摘要可能不同。
3. **`GameMode` 改变规则摘要**：`rules_digest` 对应默认模式；选其它模式要取 `game_modes[]` 里那一行。
4. **`-SPEEDCONTROL` 不是调速**：它只控制战役速度控件是否可见；真正的速度数值在 spawn.ini 的 `[Settings] GameSpeed`，或无头工具的 `--speed`。
5. **地图文件放错位置**：`-SPAWN` 只从 spawn.ini 同目录解析 `Scenario`，找不到就失败，不会回退到零售目录的 `spawnmap.ini`。
6. **大小写与子串**：零售开关大小写不敏感且部分子串匹配；路径含 `-CD` 之类不会误触发（无头命令与捕获参数绕过零售表），但不要依赖这一点去拼参数。
7. **退出码 1 既可能是 `failed` 结果也可能是参数错误**：`spawn_result.json` 的 `reason` / `failure` 才是判据；`-h` 也返回 1。

---

## 6. 出处索引

- 参数分派：`src/main.rs`、`src/entry.rs`、`src/app/frontend/launch.rs`
- 零售开关：`src/app/frontend/startup_options.rs`
- Mod 开关：`src/app/mods.rs`（`take_switch`）
- RA2 模式：`src/util/ra2_launch.rs`
- Ares 设置：`src/util/ares_launch.rs`
- 探测报告：`src/app/spawn_probe.rs`
- spawn.ini 解析：`src/app/frontend/cncnet_spawn.rs`
- 结果文件与退出码：`src/app/cncnet.rs`（`ExternalLaunchReport`）
- 随机地图文件：`src/app/random_map_file.rs`
- 速度可选值：`src/sim/game_options.rs`（`is_selectable_game_speed`）
- 配置：`src/util/config.rs`（`[paths] ra2_dir` / `mod`）
- 权威文档：`docs/spawn.md`、`tools/spawn/README.md`
- 可运行示例：`tools/spawn/run.sh`、`tools/spawn/spawn-e2e.mjs`

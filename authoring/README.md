# OpenWDT-X 内容制作工作区 · 1.2 / v0.0.38 整合
本目录是作者侧资料，不是独立启动程序。当前心灵游戏0.6.0已包含30名固定指挥官和4名关键人物。
正式文件：`content/v2-packages/yuris-revenge/{initial,commanders,personages,presentation}.json`。
作者文件保留稳定ID和双语资料；`factions/bindings.runtime.json`将作者势力ID映射到现有剧本ID。
在仓库根目录执行：
```sh
node authoring/scripts/fixed-roster.mjs check content/v2-packages/yuris-revenge authoring/factions/bindings.runtime.json
```
暂存脚本不会覆写正式剧本。编辑作者数据后须按实际运行时格式审阅合并，更新内容版本并归档旧版。
四名关键人物的正式驻地/效果已在 `personages.json` 中实现；作者侧 `effectDraft` 仅保留设计记录。
头像暂用预设徽标，未附原游戏素材。旧版通用指南可能含历史示例，运行时校验优先。

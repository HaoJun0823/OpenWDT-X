# Mind Games / 心灵游戏战术模组

此目录属于剧本的独立战术资源，原版资源不进入 Git。

- `manifest.json`：OpenWDT-X 路由识别的稳定 Mod ID 和版本。
- `mod.ini`：VERA20K 模组元数据，随源码发布。
- `payload/`：本机合法取得的完整原版 INI 基线（使用提供的 29 个 INI，保持原始字节）。可在这里开展本地修改；禁止未经授权分发原版文件。未来由你提供 `rules.wasm` / `ui.wasm`，不要把占位模块当成成品。
- `source/`：项目原创 Mod 源代码、可公开分发的补丁和制作资料；后续可将自己编译的 wasm 放入本地 `payload/`。

将你的 `ini.zip` 解压到 `payload/`，不要多嵌套一层文件夹。主菜单「战术环境」中 VERA20K 的模组模式选择「剧本 Mod」，保存。新对局从剧本路线取 `mind-games@0.1.0`，复制文件到该局隔离的 `Mods/mind-games/`，生成、探测和启动统一使用 `--mod mind-games`。未导入或版本不符会拒绝启动，不会悄悄改成原版。

默认保留「原版」模式，以便和之前已经实测成功的战局进行 A/B 测试。教程没有指定 Mod，因此仍使用原版。当前没有任何自定义 WASM、AI 风格或军备改动；完整原版 INI 即开发起点。战局中的差异数据以后通过独立 manifest/地图传递，不要写回共享 Mod。

## Licensing / 授权

Independently licensable original scenario data and creative material follow
[CC BY-NC-SA 4.0](../../../LICENSE.md). Original executable modules or other software
forming part of the GPL-covered engine and corresponding source use GPLv3;
independent future modules must carry their own compatible license.
The local retail INI payload and third-party SDK/code/assets retain their
applicable upstream terms. No local retail file is relicensed by this notice.

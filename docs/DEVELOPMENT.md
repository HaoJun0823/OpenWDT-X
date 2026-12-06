# 运行、开发和更新

## 日常运行

Node.js 22+；Windows 双击 `start.bat`，其他系统执行 `npm start`。默认端口 4790，仅绑定本机。
`npm start -- --debug` 是同一应用的调试模式。
正常新数据目录 `data/local/`，Debug 默认 `data/local-debug/`；已有旧目录按兼容说明读取。

可选 `OWDT_PORT`、`OWDT_DATA_DIR`。老的 `OWDT_V2_PORT`、`OWDT_V2_DATA_DIR` 作为兼容别名，现行变量优先。
若需要多个本地实例，必须分别指定端口及独立数据目录。

## 测试和检查

```sh
npm test
npm run check
npm run test:kernel
npm run test:local
npm run test:legacy
npm run check:authoring
```

`tests/legacy-*.test.mjs` 对历史实现回归，其他测试面向现行内核、本地服务、UI 模块及公共地理逻辑。
`examples/`、`scripts/*-lab.mjs`、`scripts/*-demo.mjs` 是开发/检查工具，不应新增独立游戏入口。
第三方地图源数据与许可保留在 `third_party/`。

## 更新已有仓库

1. 关闭游戏，备份未提交修改与整个 `data/`；不要复制个人存档到 Git。
2. 完整 ZIP 应解压到新目录。可将原 `data/` 复制到新目录；旧 `data/v2/` 能直接被识别。
3. 或在干净的相应 Git 基线执行 `git am <patch文件>`。如有本地修改，先提交或另行备份。
4. 运行 `npm run check`、`npm test`，然后通过 `start.bat` 验收主菜单和旧战役。

不要仅覆盖旧源码文件：文件夹迁移时会遗留退役路径。不要在正常运行时启动 `legacy/apps/server/`。
目前 `docs/reference/` 中的旧 VERA20K CLI 说明仅作历史协议参考；以现行适配器的 0.4.5+ 契约（已验证 0.4.8）为准。


# External-game Mod resources / 外部游戏模组资源

This is a shared external-game content directory, independent of the
scenario packages. A scenario references an exact mod identity/version;
two packages can reuse the same installation.

```text
content/mods/
  vera20k/
    <mod-id>/
      manifest.json
      payload/
        ... local mod files ...
  <another-adapter-id>/
    <mod-id>/
      manifest.json
      payload/
```

Copy the example manifest from `manifest.example.json` in the backend
directory into a new mod directory, and rename it `manifest.json`. Put
the legally obtained mod files in `payload/`. The example is not itself
an installed mod. No external game or mod files are distributed here.

A scenario may add `modRefs` to its own manifest:
`[{"backendId":"vera20k","id":"example-mod","version":"1.0.0"}]`.
Missing files or mismatched versions are reported in the scenario
briefing. The catalog only checks manifest identity and payload presence,
not game compatibility, content digest, licensing or safety.

The active VERA20K adapter supports the optional Mind Games route declared
in `content/packages/yuris-revenge/tactical.json`. The local `modMode=scenario`
setting activates the referenced mod in a per-match isolated directory.
Stock is the default for compatibility. See [Mind Games workspace](vera20k/mind-games/README.md).
Only a validated ID/version and allowed local file types are accepted. The
scenario cannot specify arbitrary command lines, paths or executable scripts.

Payload directories are ignored by Git by default to avoid accidentally
redistributing proprietary files. To distribute licensed content, review
its license and intentionally package the permitted files separately.

## Licensing / 授权

Independently licensable original scenario data and creative material follow
[CC BY-NC-SA 4.0](../LICENSE.md). Original executable modules or other software
forming part of the GPL-covered engine and corresponding source use GPLv3;
independent future modules must carry their own compatible license.
The local retail INI payload and third-party SDK/code/assets retain their
applicable upstream terms. No local retail file is relicensed by this notice.

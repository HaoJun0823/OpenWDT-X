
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

**The current runtime does not activate these mods.** The local adapter
owner must determine the actual VERA20K `-mod` resource format, safe
installation/working directory and compatibility handshake before
implementing execution. Existing mock/no-mod behavior is unchanged.
No raw CLI arguments or executable scripts are accepted as a mod reference.

Payload directories are ignored by Git by default to avoid accidentally
redistributing proprietary files. To distribute licensed content, review
its license and intentionally package the permitted files separately.

# v0.0.41 validation

- Focused regression: 46 cases in the initial run; two new Mod tests initially failed because of an escaped regex. After correction, all 5 tests in allied-mod.test.mjs passed. The other 44 targeted cases passed.
- `npm run check`: exit 0.
- Full regression status at packaging:

```text
Full regression was still running at packaging; targeted suites and content checks completed. Do not treat a partial test run as a full pass.
```

The maintainer has confirmed real v0.0.40 launch/result reception. Actual v0.0.41 Windows/VERA20K team and Mod playthrough remains unverified. Browser automation was blocked by the environment. Test process doubles are not real game runs.

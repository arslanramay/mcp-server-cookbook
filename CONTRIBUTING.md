# Contributing

Corrections and improvements are welcome, especially when an SDK release changes an API used here.

## Ground rules

- **Run what you write.** Every code sample and command in a guide must have been run against the versions in [package.json](package.json) and [requirements.txt](requirements.txt). If something cannot be run locally (a cloud deployment, a real OAuth flow), say so in the guide.
- **Both languages, same behaviour.** A lesson's Python and TypeScript servers should expose the same tools with the same names and behave the same way. Where an SDK cannot do something the other can, explain the difference in the guide rather than hiding it.
- **Tests for every change.** Add or update tests in both languages. Lesson 08's contract snapshots must be regenerated deliberately, and the diff reviewed.
- **Keep lessons self-contained.** A reader should be able to open one lesson folder and follow it. Shared code is limited to `lessons/_support/` and the root `conftest.py`.
- **Plain English.** Short sentences, no hype. Comments explain why, not what.

## Setup and checks

```bash
make install
make test-all
```

`make test-all` runs pytest, `tsc` and Vitest. All three must pass before you open a pull request.

## Updating an SDK version

1. Bump the version in `package.json` (exact pin) or `requirements.txt` (range), and reinstall.
2. Run `make test-all` and fix what breaks.
3. Rerun the commands in each affected guide and update any output shown.
4. Update the version table in the [README](README.md#versions).

## Adding a lesson

Use the next number, mirror the existing folder layout (`README.md`, `python/`, `typescript/`), give Python modules and test files names that are unique across the repository (pytest imports them by basename), and add the lesson to the table in the README.

## Security issues

If you find a security problem in an example that someone might copy into production, open an issue describing the pattern. Do not include working exploits against third-party services.

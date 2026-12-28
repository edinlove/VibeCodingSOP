# VibeCodingSOP — English Entry

> Current maintenance entry. The original English README is preserved verbatim at [docs/history/README-EN-original.md](docs/history/README-EN-original.md). The Chinese [README.md](README.md) and [MAINTENANCE.md](docs/MAINTENANCE.md) are the authoritative current documentation; older English instructions, paths and test counts are historical only.

VibeCodingSOP (VCSOP) is a local Markdown mind map editor with Prompt Library, DeckScript, deterministic Slide compilation, plab and voice2md. The web UI, VS Code extension and Obsidian plugin share the same backend and the `<data directory>/vcsop/` data root.

## Quick start

```bash
npm ci
npm test
npm run serve:dist:watch
```

Open `http://localhost:14729/`. The development watch server is not a production installation flow. Do not run concurrent builds/writes against shared `dist/`; use an isolated port and temporary data root for acceptance. The last tested environment was Node v26.15.1 / npm 11.21.3. No minimum Node version is declared in `engines`.

Source mode: `node hosts/server.js` (the repository root has no `server.js`). Frontend-only build: `npm run build`. Extension packaging: `npm run build:vscode`. Obsidian full directory: `npm run build:obsidian`. Both packages: `npm run build:release`. The version is maintained by the project owner in `package.json`; reload the host and verify the native settings title, not the archive filename.

## Current constraints

- User data is under `<data directory>/vcsop/`; never append it twice to an explicitly selected working directory. A selected plab vault folder is used as-is. `plab/plab.json` is the single plab config source.
- Preserve scenario text and Library/framework originals. Defaults and per-run overrides are separate; blank overrides mean "none" for this run, not a silent fallback.
- Keep incomplete/truncated c drafts separate from formal c/HTML. Saving a file does not prove model generation completed.
- API keys stay in the user's account file, never Git, logs, screenshots, prompts or release packages.
- Classic scripts and referenced CSS need their page `?v=` values updated; backend changes require a service restart. Obsidian's native settings controls and folder-selection behavior must remain intact.
- Do not delete/move tmp, logs, backups, historical docs, real vaults or user data without explicit authorization. Archival stages T0–T5 have not been executed.
- Slide's new architecture is paused; long-c multi-part merging and Ollama remain undecided/pending. Mac installation and folder-selection acceptance have not been verified here.

## Further reading

[Architecture](docs/ARCHITECTURE.md), [data contracts](docs/DATA-CONTRACTS.md), [configuration matrix](docs/CONFIG-MATRIX.md), [current agent rules](AGENTS.md), [historical index](docs/HISTORY.md). License: MIT.

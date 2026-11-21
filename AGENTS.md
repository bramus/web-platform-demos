# Agent Instructions

This repository is a collection of self-contained web demos powered by [`codepen-demokit`](https://www.npmjs.com/package/codepen-demokit) and synced with CodePen 2.0 via [CodePen Commander](https://www.npmjs.com/package/codepen-commander). Every agent working in this repository MUST follow the rules below.

## 1. Required Agent Skill: Modern Web Guidance

Every agent working on demos (HTML, CSS, or client-side JavaScript) in this repository MUST have and use the [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance) (`modern-web-guidance`) skill ([GitHub](https://github.com/GoogleChrome/modern-web-guidance)).

- **Mandatory usage**: Consult the `modern-web-guidance` skill first whenever creating, updating, or reviewing HTML, CSS, or client-side JavaScript in any demo, and follow its workflow and recommendations.
- **Agent requirement, not an npm dependency**: `modern-web-guidance` MUST be provided by the agent environment—never install it via npm (`npm install modern-web-guidance`), never add it to `package.json` (`dependencies` or `devDependencies`) at the repository root or inside any demo folder, and do not commit skill files into this repository. Invoking the skill's CLI on demand via `npx`/`pnpx` as part of its workflow is expected.
- **If the skill is unavailable**: Do not silently skip it or install it into the project. Inform the user that the `modern-web-guidance` skill is a prerequisite for their coding agent (see the [installation guide](https://github.com/GoogleChrome/modern-web-guidance)) before proceeding with demo code changes.

## 2. Folder Structure & Naming

All demos live inside `src/`. Use clear, descriptive `kebab-case` names for all demo and group folders.

- **Index page**: Provided automatically by `codepen-demokit` (configured via `site` in `config.json`). You only need to place `index.html`, `styles.css`, or `scripts.js` at `src/` root if you intentionally want to override the default index UI.
- **Standalone demo** (directly inside `src/`):
  ```text
  src/<demo-name>/
  ├── index.html      # or Pen entry files (e.g. index.pen.html)
  ├── styles.css      # optional
  ├── scripts.js      # optional
  ├── .cdpn.json      # optional; CodePen sync metadata, or info-only when not synced
  └── .codepen/       # CodePen 2.0 config (pen.config.json)
  ```
- **Grouped or nested demos** (related demos sharing topic folders inside `src/`):
  ```text
  src/<group-name>/
  ├── <demo-one>/
  │   ├── index.html
  │   ├── styles.css  # optional
  │   ├── scripts.js  # optional
  │   ├── .cdpn.json  # optional (sync metadata, or info-only when not synced)
  │   └── .codepen/
  │       └── pen.config.json
  └── <subgroup-name>/
      └── <demo-two>/
          ├── index.html
          ├── styles.css
          └── .codepen/
              └── pen.config.json
  ```

- Reuse an existing `src/<group-name>/` directory whenever a new demo clearly belongs to that topic.
- Create a new `src/<group-name>/` directory when building a series of related demos around the same feature or topic.

## 3. Self-Contained Demo Rules

Every demo folder MUST be self-contained and portable so it can be opened, served, or copied independently without breaking—and so it syncs cleanly as a standalone CodePen 2.0 Pen:

1. **Entry point / `.cdpn.json` discovery**:
   - `codepen-demokit` discovers and lists any folder inside `src/` that contains a `.cdpn.json`, `index.html`, or Classic Pen `index.pen.html` file.
   - Include an `index.html` entry point so standalone demos render cleanly in the browser, or preserve the existing file layout (e.g., `index.pen.html` + `.codepen/` + `.cdpn.json`, or `package.json` with CodePen's `packages` block) for Pens cloned or forked from CodePen via `cdpn`—`codepen-demokit` automatically handles CodePen's `classic` and `packages` blocks in both `start` and `build`.
2. **Local assets stay inside the demo folder**:
   - Store local files (stylesheets, scripts, images, SVGs, fonts, media, data files) inside that demo's folder and reference them with relative paths (`./...`).
3. **No cross-demo coupling**:
   - Never import or reference files from `src/` root, the repository root, or sibling demos (e.g., `../other-demo/...`).

## 4. CodePen Sync (`cdpn:*` & CodePen Commander)

This repository uses `codepen-demokit` (powered by CodePen Commander / `cdpn` under the hood) to keep demos in `src/` synced with CodePen 2.0:

- Bulk sync commands (configured via `codepen.user` and `codepen.defaultVisibility` in `config.json`):
  - `npm run cdpn:sync` — two-way sync across `src/`
  - `npm run cdpn:push` — push local edits and create Pens for unlinked demos
  - `npm run cdpn:pull` — pull remote updates (supports `-- --force`)
  - `npm run cdpn:delete` — delete linked Pens on CodePen while keeping Pen metadata (`--keep-info`) in `.cdpn.json`
  - All bulk commands support optional folder scoping (e.g., `npm run cdpn:push -- scroll-driven-animations`) and `-- --dry-run`.
- Cloning or scaffolding a Pen into `src/`:
  - `npm run cdpn:clone -- [options] <url> [folder]` — passes arguments through to `cdpn clone` inside `src/` using `codepen.user` from `config.json` (e.g., `npm run cdpn:clone -- https://codepen.io/user/pen/slug group/my-demo`).
  - `npm run cdpn:new -- [options] [folder]` — passes arguments through to `cdpn new` inside `src/` using `codepen.user` from `config.json` (e.g., `npm run cdpn:new -- group/my-demo`).
- Creating a new local (unsynced) demo:
  - Whenever creating a new demo in `src/` that has not been synced with CodePen yet (i.e. not yet linked to a remote Pen via `pen_id`/`url` in `.cdpn.json` and not cloned/scaffolded via `cdpn`), automatically create a `.codepen/pen.config.json` file inside the demo folder containing the required `fingerprint-1` and `validate-1` blocks (using the current UTC ISO 8601 timestamp for `createdAt`):
    ```json
    {
      "blocks": {
        "fingerprint-1": {
          "createdAt": "<ISO-8601-UTC-timestamp>",
          "disabled": false,
          "name": "fingerprint-1",
          "version": "latest"
        },
        "validate-1": {
          "createdAt": "<ISO-8601-UTC-timestamp>",
          "disabled": false,
          "name": "validate-1",
          "version": "latest"
        }
      }
    }
    ```
  - Do not overwrite an existing `.codepen/pen.config.json` (e.g. in demos cloned, forked, or scaffolded via `cdpn`, or demos that already declare additional blocks such as `classic-1` or `packages-1`).
- Other single-Pen commands via `npx cdpn`:
  - Pass `--json` and explicit flags when running non-interactively (e.g., `-t "<title>"`, `--access <Public|Private|Protected|Collaborators>`, `-m "<label>"`, `--yes`).
- Sync metadata files:
  - `.cdpn.json` can exist both when a demo is synced with CodePen (full sync metadata including `url`, `pen_id`, `files`, and `info`) and when it is not synced yet (containing only the `info` field—e.g. `title`, `description`, `tags`, `access`, `template`—such as after `cdpn delete --keep-info` or when pre-configuring Pen metadata before the first push).
  - Commit `.codepen/` and any `.cdpn.json` (contains no secrets) inside each demo folder so Pen configuration, metadata, and sync state persist across machines.
  - Never commit API keys or `.cdpn` files.
  - Do not manually edit sync fields (`url`, `pen_id`, `last_synced_version_id`, `last_synced_info_hash`, `files`, etc.) in `.cdpn.json`; let `cdpn` manage them (only the `info` field may be edited manually).

## 5. Keeping the Demo Index Up to Date

- The web index page and `dist/demos.json` are **automatically built** by `codepen-demokit` from `src/` subfolders containing a `.cdpn.json` or `index.html` file (reading each demo's title/description from `index.html` and/or `.cdpn.json`, plus any `.cdpn.json` URL). Never manually edit `dist/`.
- Whenever you add, clone, fork, scaffold, push to CodePen for the first time, rename, move, or remove a demo, update the `## Demos` section in `README.md`.

## 6. Local Verification

- Give each demo's `index.html` a descriptive `<title>` and an optional `<meta name="description" content="...">` (or set `info.title` / `info.description` in `.cdpn.json`) so it displays cleanly on the index card.
- Preview locally with `npm start` (serves at `http://127.0.0.1:3000`), or `npm start "group/demo"` to serve a single demo directly as the root.
- Verify static production builds with `npm run build` (outputs deployable static site to `dist/`).

# Dynamic Pages

Instructions for coding agents that work on this project.

## Project overview

- An Obsidian community plugin that adds editable databases, simple tables, charts, page layouts and a slash menu to notes.
- TypeScript and Svelte 5, bundled by esbuild into one `main.js`. Charts use `d3-scale` and `d3-shape`.
- Works on desktop and mobile (`isDesktopOnly` is `false`).
- Read these before you change how something works:
    - [`docs/design-rules.md`](docs/design-rules.md): why the plugin stores things the way it does.
    - [`README.md`](README.md): what each feature does, for users.
    - [`skills/dynamic-pages/SKILL.md`](skills/dynamic-pages/SKILL.md): the full text format of every block.

## Design rules

These come first. A change that breaks one of them is wrong, even if it works.

- **Notes stay readable without the plugin.** Content is normal Markdown and note properties. Settings are short, readable YAML.
- **Never put page text inside a code block.** Links and tags in it would stop working.
- **Charts never store data.** They read a database, or the table directly above them.
- **Widgets are solid in Live Preview.** The cursor does not enter them, clicks work inside them, and **Edit source** shows the raw text.
- **Keep what you do not know.** Saving a block must keep settings the plugin does not recognize.
- **Never lose the user's work.** Changes in a database can be undone, and removing a row from a database keeps its note.
- **Notes made with an older version keep working.**

## Commands

Use npm and a current Node.js LTS.

```bash
npm install
npm run dev     # builds again after each change
npm run build   # type check and production build
npm run lint
npm test
```

- Run `build`, `lint` and `test` before you call a change finished. Look at their full output, not a filtered part of it.
- `npm run build` checks types in `.ts` files only, not in `.svelte` files. Take extra care with types there.
- GitHub runs the build and lint on every push.

## Structure

```
src/
  main.ts          Loads the plugin and turns features on and off
  settings.ts      Settings, their defaults and the settings tab
  styles.css       Styles that Svelte components cannot hold
  features/
    feature.ts     Base class of every feature
    db/            Databases: table, board and chart views
    table/         Simple tables
    chart/         Charts
    layout/        Columns, covers and icons
    slash/         Slash menu and templates
  shared/          Code that several features use
    editor/        Finds blocks in a note and draws them in Live Preview
    data/          Rows, properties, filters, sorting and grouping
    grid/          Cells and keys, the same in simple tables and databases
tests/             Automated tests, with a stand-in for Obsidian
docs/              Design rules and README images
skills/            A Claude skill that teaches the text format
```

### How a feature works

- Each feature is a class that extends `Feature`. Its `register()` runs once when the plugin loads; `onload()` runs each time the feature is turned on.
- `registerBlock()` draws a code block (`dp-db`, `dp-chart`) in both Reading view and Live Preview. Test both.
- `slashItems()` returns what the feature adds to the slash menu.
- A feature that is off must leave nothing behind: its blocks show as plain text.

## Coding conventions

- Keep `main.ts` small. Feature code belongs in `src/features/`; move code to `src/shared/` when a second feature needs it.
- Give each file one job. Split a file when it grows well past 300 lines and has parts that make sense on their own.
- TypeScript is strict. Do not get around it with `any`.
- Look in `src/shared/` before writing a helper. Numbers, dates and text sorting are in `values.ts`; filters and grouping are in `data/query.ts`.
- Change note properties with `updateProperties()`, which first saves what was typed in open editors.
- Put styles in the Svelte component. Use `src/styles.css` only for menus, modals and Obsidian's own elements. Use Obsidian's CSS variables, so themes work. Tailwind only builds that file; its utility classes are not loaded.
- Use the `register*` helpers for events, intervals and DOM listeners, so everything stops when a feature is turned off.
- Avoid Node and Electron APIs, which do not exist on mobile.
- Avoid new dependencies. Everything except Obsidian and CodeMirror is bundled into `main.js`.
- Comments explain why, in short plain sentences.

## Testing

- `npm test` runs `tests/*.test.ts` with Node's own test runner. Add a test when you change parsing, filters, sorting, grouping or chart data.
- Try changes to widgets in Obsidian itself, in Live Preview and in Reading view. Check that the text in the note is right too, not only what is on screen.
- Use a test vault, never a real one. To link this folder to it, make `<vault>/.obsidian/plugins/dynamic-pages` a link to the project folder. Obsidian then loads each new build after a reload.
- The oldest supported version is 1.7.4, set by `minAppVersion` in `manifest.json`. The installed `obsidian` types can be newer, so check that an API exists in 1.7.4 before you use it, or handle its absence as `src/shared/menu.ts` does.
- Large folders matter: a database can have thousands of rows. Do not do slow work for each row or each comparison.

## Text in the interface

- Use sentence case for headings, buttons and titles.
- Keep it short, and free of jargon.
- In instructions, use **bold** for labels, "select" for actions, and arrows for navigation: **Settings → Community plugins**.

## Security and privacy

Follow Obsidian's developer policies and plugin guidelines.

- The plugin works offline. It makes no network requests of its own and collects no data. Do not change that.
- Never run code from the internet, or text from a note as code.
- Read and write only inside the vault, and only what the feature needs.

## Never change after the first release

- The plugin `id`, `dynamic-pages`.
- Command ids, such as `insert-database`.
- The names of blocks and properties in notes: `dp-db`, `dp-chart`, `dp-table`, `[!columns]`, `cover`, `icon`, `cover-position`.

## Git and releases

- Commit or push only when Mark asks.
- Never commit `main.js` or `node_modules/`. `styles.css` is generated but is committed: run `npm run build` first, because `npm run dev` writes a different version of it.
- `npm version <x.y.z>` updates `package.json`, `manifest.json` and `versions.json`. It also makes a commit and a tag. The tag must be the bare version, without a `v`: use `--tag-version-prefix=""`.
- Pushing a tag makes GitHub build a draft release with `main.js`, `manifest.json` and `styles.css`. Check it, then publish it by hand.

## When you change a feature

Update what describes it in the same change:

- `README.md`, if users will notice.
- `skills/dynamic-pages/SKILL.md`, if the text format changes.
- `docs/design-rules.md`, if a rule changes.

## Links

- API documentation: https://docs.obsidian.md
- Developer policies: https://docs.obsidian.md/Developer+policies
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Style guide: https://help.obsidian.md/style-guide

# Dynamic Pages

An [Obsidian](https://obsidian.md) plugin that makes notes work more like an app: editable databases, tables with totals, charts, columns, covers and a slash menu.

Everything stays plain text. If you open a note without the plugin, you still see normal Markdown tables, properties and short, readable settings.

<img src="docs/images/database-table.png" alt="A database shown as a table, with colored options, links, dates and numbers" width="780">

> **Beta.** Databases change the properties of your notes. Keep a backup of your vault.

## Features

You can turn each one on or off in **Settings → Dynamic Pages**.

### Slash menu

Type `/` at the start of a line or after a space to insert headings, lists, any of the widgets below, or your own templates.

<img src="docs/images/slash-menu.png" alt="The slash menu, with Database selected" width="350">

### Simple tables

A Markdown table with column types (text, number, checkbox, date), totals and sorting. The settings are in a comment above the table:

```markdown
<!-- dp-table: Packed=checkbox, Cost=number, total=Cost -->
| Packed | Item  | Cost |
| ------ | ----- | ---: |
| [x]    | Tent  | 2100 |
| [ ]    | Stove |  640 |
```

To change a table you already have, put the cursor in it and run **Turn this table into a simple table**.

<img src="docs/images/simple-table.png" alt="A simple table with checkboxes, dates and a total row" width="589">

### Databases

Each row is a note in a folder, and each column is a property. Show the notes as a table, a board or a chart, with sorting and filters for each view.

<img src="docs/images/database-board.png" alt="The same database shown as a board grouped by status" width="780">

````markdown
```dp-db
source:
  folder: Tasks
fields:
  - key: status
    type: select
  - key: due
    type: date
views:
  - name: Table
    type: table
  - name: Board
    type: board
    group: status
```
````

To show the same database in another note, use **Existing database** in the slash menu:

````markdown
```dp-db
database: "[[Task list]]"
view: Board
```
````

### Charts

Bar, line and pie charts that read a database, or the table directly above them. Charts never store numbers of their own.

<img src="docs/images/charts.png" alt="A line chart of hours by month next to a pie chart of tasks by status" width="780">

````markdown
```dp-chart
database: "[[Task list]]"
type: line
group: due
by: month
value: hours
```
````

### Columns, covers and icons

Columns are callouts, so the links in them keep working. You can drag the line between two columns to change their widths.

```markdown
> [!columns|60-40]
> > [!col]
> > Left
>
> > [!col]
> > Right
```

A cover and an icon are two properties of the note: `cover: "[[mountains.jpg]]"` and `icon: rocket`.

<img src="docs/images/layout.jpg" alt="A note with a cover, an icon and two columns" width="780">

<sub>Cover: *The Water Fan* by Winslow Homer.</sub>

## Good to know

- You do not have to write these settings. Everything can be changed in the widgets. To see the text behind one, use **Edit source**.
- Saving from a database or chart removes YAML comments in its block. Settings the plugin does not know are kept.
- Renaming a column changes its title, not the property in your notes. Renaming an option changes the notes that use it.
- Removing a row from a database keeps the note.
- The plugin makes no network requests of its own and collects no data. If you set a web address as a cover, Obsidian loads that picture from the internet.

## Use it with Claude

[`skills/dynamic-pages`](skills/dynamic-pages/SKILL.md) teaches Claude to write notes in this format. Copy the `dynamic-pages` folder to `.claude/skills` in your vault.

## Install

In Obsidian, open **Settings → Community plugins → Browse** and search for **Dynamic Pages**. You can also find it in the [community directory](https://community.obsidian.md/plugins/dynamic-pages).

To install it by hand:

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them in `<your vault>/.obsidian/plugins/dynamic-pages/`.
3. Reload Obsidian and turn on **Dynamic Pages** in **Settings → Community plugins**.

It needs Obsidian 1.7.4 or newer.

## Development

```bash
npm install
npm run dev     # builds again after each change
npm run build   # type check and production build
npm run lint
npm test
```

The code of each feature is in `src/features/`, and what they share is in `src/shared/`. The rules behind the design are in [`docs/design-rules.md`](docs/design-rules.md).

## License

[MIT](LICENSE)

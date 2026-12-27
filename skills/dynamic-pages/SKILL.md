---
name: dynamic-pages
description: Format for the Dynamic Pages plugin in Obsidian. Use when creating or editing Markdown notes in an Obsidian vault that has this plugin, and the note could use a table with totals or checkboxes, a database of notes (table or board), a bar, line or pie chart, side-by-side columns, or a cover and icon. Also use when a note contains dp-db, dp-chart, dp-table or [!columns].
---

# Dynamic Pages notes

The plugin draws interactive widgets from plain Markdown. You write the text, and the plugin does the rest. Do not write HTML or scripts for these things.

Most notes need only normal Markdown. Add a widget where it helps the reader, not to show that it exists.

## Which one to use

| The content | Use |
| --- | --- |
| A few rows that belong to this page, such as a budget or packing list | Simple table |
| Items that each deserve a note, or have a status, owner or date to track | Database |
| The same items again on another page | Linked database |
| Numbers to compare or follow over time | Chart |
| Two or three short things to see side by side | Columns |
| A small table that is only read | Normal Markdown table |

## Simple table

A normal Markdown table with a comment on the line directly above it, with no blank line between them:

```markdown
<!-- dp-table: Packed=checkbox, Weight (g)=number, Buy by=date, total=Packed, total=Weight (g) -->
| Packed | Item  | Weight (g) | Buy by     |
| ------ | ----- | ---------: | ---------- |
| [x]    | Tent  |       2100 | 2026-12-18 |
| [ ]    | Stove |        640 | 2027-01-05 |
```

- Types: `text` (the default, leave it out), `number`, `checkbox`, `date`.
- `total=Column` adds up a number column or counts ticked checkboxes. `average=Column` works on number columns.
- **Never write a totals row yourself.** The plugin shows it.
- Number cells hold only a number. Put the unit in the header: `Cost (€)`, not `12 €`.
- Checkbox cells are `[x]` or `[ ]`. Dates are `YYYY-MM-DD`.
- In the comment, put a column name in double quotes if it contains a comma, `=` or `--`, or if it is called Total or Average: `"Cost, net"=number`. Brackets and signs such as `€` need no quotes.
- There are no formulas. If the user needs a calculated column, such as what is left to pay, write the numbers in and say that they do not update.
- Without settings, use `<!-- dp-table -->`.
- Write a `|` inside a cell as `\|`, also in links: `[[Note\|text]]`.

## Database

Every note in a folder is a row, and its properties are the cells. **The rows are never written in the block.** To make a database with content, create both the block and one note for each row.

The block, in any note **outside** the rows folder:

````markdown
```dp-db
source:
  folder: Projects/Tasks
fields:
  - key: status
    label: Status
    type: select
    options:
      - name: To do
        color: yellow
      - name: Doing
        color: blue
      - name: Done
        color: green
  - key: owner
    label: Owner
    type: link
  - key: due
    label: Due
    type: date
  - key: hours
    label: Hours
    type: number
views:
  - name: All tasks
    type: table
    sort:
      field: due
      direction: asc
  - name: Board
    type: board
    group: status
  - name: Open work
    type: table
    fields: [owner, due]
    filters:
      - field: status
        op: is not
        value: Done
  - name: Hours per month
    type: chart
    chart:
      type: bar
      group: due
      by: month
      value: hours
      summary: sum
```
````

One row, `Projects/Tasks/Write the brief.md`:

```markdown
---
status: To do
owner: "[[Alice Novak]]"
due: 2026-12-18
hours: 6
---
```

- `folder` is the full path from the top of the vault. Notes in its subfolders are rows too, so keep other notes out of it, or list them in `source.exclude` by their path inside the folder, without `.md`.
- The file name is the name of the row. Do not add a field for it.
- `key` must match the property name in the row notes exactly. `label` is only the column title.
- Only `source.folder`, and `key` for each field, are required. Give a field its `type`, because without it the field is text. Options that are not listed still show, with a colour of their own.
- For an empty property, write the key with nothing after it (`rating:`) or leave it out. Both work.
- Field types: `text`, `number`, `date`, `checkbox`, `select`, `link`.
- `checkbox` properties are `true` or `false`. `select` and `link` can hold a list.
- Values of a `select` must be spelled exactly like the option names.
- `views` is optional. Without it there is one table. In a view, `fields` chooses and orders the columns; without it all are shown.
- A board uses `group`, usually a `select` field. Its `fields` are what the cards show.
- All views can have `filters`. They go next to `type`, also for a chart view, not inside `chart`. Tables and boards can have one `sort`, by one field (`asc` or `desc`).
- Rows without a value come last in a sort and in the last lane of a board.
- Three file values work like fields in `sort`, `filters` and `group`: `file.name`, `file.ctime` (created) and `file.mtime` (changed). The two dates can also be in a view's `fields`.

A new rows folder can be anywhere, such as `Books` or `Projects/Tasks`. File names cannot contain `\ / : * ? " < > | # ^ [ ]`, so leave these out of the title of a row.

Before you add a database on an existing folder, read a few of its notes and use their real property names and values. Add only the fields that help. The other properties stay in the notes.

## Linked database

Shows a database that is set up in another note. Changes are saved in that note.

````markdown
```dp-db
database: "[[Task list]]"
view: Board
```
````

`view` is the name of the view to open first, exactly as in the database. It is optional. These two are the only settings: a linked database has the same views and filters as the original, so add a view there if you need another one. If two notes have the same name, link with the path: `"[[Projects/Task list]]"`. The link points to the note with the `dp-db` block, not to the rows folder. Only the first database of a note can be linked, so give each database its own note if others should use it.

## Chart

From a database:

````markdown
```dp-chart
database: "[[Task list]]"
type: line
title: Planned hours
group: due
by: month
value: hours
summary: sum
```
````

From a table: leave out `database` and put the chart directly under the table, with only blank lines between them. `group` and `value` are the column headers. This works with simple tables and normal Markdown tables.

````markdown
<!-- dp-table: Cost=number, total=Cost -->
| Item  | Cost |
| ----- | ---: |
| Tent  | 2100 |
| Stove |  640 |

```dp-chart
type: bar
group: Item
value: Cost
summary: sum
```
````

| Setting | Values |
| --- | --- |
| `type` | `bar` (default), `line`, `pie` |
| `group` | The field that makes the bars, points or slices |
| `by` | For dates: `day`, `week`, `month` (default), `quarter`, `year` |
| `value` | A number field. Leave it out to count rows |
| `summary` | `sum` (default with a value), `average`, `count` |
| `color` | One colour, for bars and lines |
| `title` | Optional. Without it the plugin writes one |
| `filters` | As in a database view |

- `database` can also be the note the chart is in. Use a chart block to show the chart on the page, and a chart view when a tab in the database is enough.
- `group` can be any field. For links the label is the name of the note. A row with a list counts once in each of its groups.
- Rows without a value in `group` show as "None", but with dates, bars and lines leave them out. Add an `is not empty` filter to hide them.
- Use `line` for dates, `bar` to compare, and `pie` only for parts of a whole with few slices.
- A chart shows one series. To compare two, such as planned and paid, make two charts, or let the totals of the table show it.
- Never write chart numbers in the block. They come from the table or database.

## Colours and filters

Colours: `blue`, `orange`, `teal`, `yellow`, `pink`, `green`, `purple`, `red`, `gray`. No other names and no hex codes.

A row must pass every filter. `value` can be a list, and then any of its items may match.

| Field type | `op` |
| --- | --- |
| text | `contains`, `does not contain`, `is`, `is not` |
| number | `is`, `is not`, `>`, `>=`, `<`, `<=` |
| date | `is`, `>`, `>=`, `<`, `<=`, with a fixed date such as `"2026-12-18"` |
| checkbox | `is`, with `true` or `false` |
| select | `is`, `is not` |
| link | `is`, `is not`, `contains` |

`is not` also keeps rows without a value. Add `is not empty` if you do not want them. For a link, `value` can be `"[[Alice Novak]]"` or `Alice Novak`. Dates work with or without quotes.

All types except checkbox also have `is empty` and `is not empty`, without a `value`. Write `>` and the other signs in quotes: `op: ">="`. There are no relative dates such as "this week", and no "or" between filters.

## Columns

A callout with one callout inside it for each column:

```markdown
> [!columns|60-40]
> > [!col]
> > ### This week
> > - [ ] Send the brief
>
> > [!col]
> > ### Links
> > - [[Task list]]
```

- Lines in a column start with `> > `. Between columns there is a line with only `>`.
- `60-40` are the widths in percent, one for each column. Leave them out for equal columns: `[!columns]`.
- Use two columns, or three with short text. On a narrow screen they stack.
- Tables, databases and charts work inside columns, with `> > ` before each of their lines and `> >` for blank lines. A database is often too wide for a column.

````markdown
> [!columns]
> > [!col]
> > | Month | Visitors |
> > | ----- | -------: |
> > | May   |      310 |
> > | June  |      420 |
> >
> > ```dp-chart
> > group: Month
> > value: Visitors
> > ```
>
> > [!col]
> > Text next to the chart.
````

## Cover and icon

Properties of the note:

```yaml
---
cover: "[[mountains.jpg]]"
cover-position: 40
icon: rocket
---
```

- `cover` is a picture in the vault or a web address that starts with `https://`. Use only pictures that exist. If there is none, leave it out.
- `cover-position` goes from 0 (top) to 100 (bottom). It is optional.
- `icon` is a Lucide icon name such as `book` or `rocket`, or an emoji. A name that does not exist shows as plain text, so use an emoji if you are not sure.
- The title of the note already shows under the cover, so do not repeat it as a heading.

## Check before you finish

- [ ] Links in YAML are in double quotes: `"[[Note]]"`.
- [ ] YAML is indented with spaces, and text with `: ` or `#` in it is in quotes.
- [ ] There is a blank line before and after each table, code block and columns callout. The `dp-table` comment stays directly above its table.
- [ ] Every `field`, `group` and `value` is a real key, or a header of the table above.
- [ ] Filter values are spelled exactly like the options, and the `view` of a linked database exists.
- [ ] The row notes of a new database exist. If you made up their content, tell the user, and do not present it as real.
- [ ] A chart without `database` has its table directly above it.

When you edit a note that already has these blocks, change only what is needed and keep settings you do not know. Users also change these blocks from Obsidian, so read the file again before you edit it.

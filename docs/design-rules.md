# Dynamic Pages design rules

Dec 18, 2026 · Mark

## The portability rule

Every feature must pass one test: if the `.md` file leaves Obsidian, what is left must still be readable and useful. The plugin adds editing and views on top of plain Markdown; it never hides content where only the plugin can read it.

This splits the data into two kinds:

- **Content** (table cells, row notes, page text) stays plain Markdown and properties.
- **Settings** (sort, filters, colours, chart type) are stored as short, readable YAML. Outside Obsidian you see the settings as text; nothing is lost.

## Storage per feature

Each feature keeps its content in plain Markdown and its settings in readable text, as in the table below.

| Feature | Content lives in | Settings live in | Outside Obsidian |
| --- | --- | --- | --- |
| Simple tables | A normal Markdown table | Optional hidden comment above it, e.g. `<!-- dp-table: weight=number, total=weight -->` | A normal table; the comment is invisible |
| Databases | One note per row, with properties (frontmatter) | YAML in a `dp-db` block inside one database note: row source, fields, options and colours, views | Row notes read normally; the database note shows its settings as text |
| Database elsewhere | Nothing of its own | A short `dp-db` block pointing at the database note, e.g. `database: [[Tasks]]`, plus its own view | One line of settings |
| Charts | Nothing of its own: reads a database or the table above it | YAML in a `dp-chart` block: source, chart type, group by, value | The data survives in the table or the row notes; only the picture is lost |
| Cover and icon | Note properties, e.g. `cover: Covers/mountains.jpg`, `icon: book` | Same properties | Two plain properties |
| Columns | Callouts holding normal text | The callout type, e.g. `> [!columns]` | Quoted paragraphs in reading order, links intact |
| Slash menu | Nothing: it only inserts the blocks above | Plugin settings (template folder) | Nothing to lose |

Two rules follow from this:

- **Never put page text inside a code block.** Obsidian does not treat code block text as notes: links there are not links, tags are not found, and nothing shows in backlinks or the graph.
- **A chart never stores its own data.** It is a view of a database or a table, so the numbers always exist somewhere readable.

## Widgets in Live Preview

Databases, charts and tables behave as solid widgets in Live Preview, the same as in Reading view. By default Obsidian turns a code block back into raw text when the cursor moves into it; for these features the plugin changes that.

- **Arrow keys jump over the widget.** Moving the cursor up or down never enters it, so the widget cannot be broken by accident.
- **Clicks work inside it.** Sorting, editing a cell and adding a row happen in the widget itself.
- **An “Edit source” button** shows the raw YAML or Markdown when you really want it.

This is built once in `shared/` as an editor (CodeMirror) extension and used by every feature.

## Changes from the first version

The first version was five separate jasan-\* plugins written mostly by AI. Dynamic Pages keeps their features and changes how they work underneath.

| Area | First version | Dynamic Pages |
| --- | --- | --- |
| Packaging | Five plugins: jasan-db, -table, -chart, -layout, -slash | One plugin with a toggle per feature |
| UI code | Hand-built DOM code (jasan-db alone about 14,000 lines of TypeScript) | Svelte 5 components, written by Mark |
| Database storage | Two files per database: a `.jdb` file plus a note pointing at it | One database note holding readable YAML |
| Row selection | A frontmatter rule, e.g. `jasan = entity` | Open question 1 |
| Charts | jasan-db and jasan-chart each had their own chart code | One chart engine, reading databases or tables |
| Columns | To check in the feature inventory | Callouts, so links and backlinks keep working |
| Live Preview | Cursor could enter a widget and show raw source | Widgets are solid; an “Edit source” button shows the source |

## Open questions

Eight questions are still open; each has a recommendation, to be confirmed or changed by Mark.

| # | Question | Options | Recommendation |
| --- | --- | --- | --- |
| 1 | Which notes become rows of a database? | A folder; a property rule (e.g. `type = task`); both | Folder by default, property rule as an option. A folder is easy to explain; the rule covers notes spread across the vault. |
| 2 | Where do a database’s settings live? | A `dp-db` block in a database note; a separate settings file (like Obsidian’s `.base`) | The database note. One file, readable, and it can carry a description above the widget. |
| 3 | Where are fields (columns) defined? | Stored in the database note; guessed from the row notes’ properties | Stored in the database note, because status options and colours need a home. Properties found in rows but not defined are offered as new fields. |
| 4 | What do simple tables add over Obsidian’s own table editing? | Typed columns, totals, sorting; or drop the feature | Keep only what Obsidian lacks: typed columns, totals, sorting. Build it after databases. |
| 5 | How are columns written? | Callouts; HTML `div`s; a code block | Callouts. Check the old jasan-layout format first. |
| 6 | Do old jasan-db notes keep working? | Read the old format; convert once; start fresh | No compatibility code. Convert the test vault by hand once; no one else uses the old plugins. |
| 7 | Can a chart read a plain Markdown table? | Databases only; databases and tables | Both. A chart directly under a table reads that table. |
| 8 | Should the widgets work on phones? | Desktop only; desktop and mobile | Both (the manifest already says so). Test the Live Preview widget on the Obsidian mobile app early. |

My overall view: the biggest gains over the first version are question 2 and the columns change. Both remove hidden or duplicated storage. Everything else can be decided while building databases.

## Scope board questions

Each feature also has one open item. Database storage is covered by questions 2 and 6 above, chart sources by question 7; the rest are below.

| Feature | Question | Recommendation |
| --- | --- | --- |
| Simple tables | What does a column type change? | Four types: text, number, checkbox, date. Number aligns right, formats and allows a total, sum or average. Checkbox shows ticks and counts them. Date sorts as a date. |
| Simple tables | Is the totals row written into the table? | No. Shown by the widget only, so a table edited outside Obsidian never carries a stale total. |
| Charts | Offer a static image for export? | Not in the first version. Later a “Copy as image” button, without storing the image. |
| Layouts and covers | Where do the cover and icon live? | Note properties named `cover` and `icon`. |
| Slash menu | Which plain Markdown items to list? | Headings 1 to 3, bullet, numbered and task lists, quote, callout, table, divider, code block, link to a note, embed. |
| Slash menu | Where do templates come from? | Use the folder set in Obsidian’s own Templates plugin, with a Dynamic Pages setting to override it. |
| Images and video | In the first version? | No. Keep it on the list for after the first release; Obsidian’s own embed width covers the basic need. |

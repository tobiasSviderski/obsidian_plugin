<script lang="ts">
	import type { Readable } from 'svelte/store';
	import Filters from '../../../shared/components/Filters.svelte';
	import { filterRows, sortRows } from '../../../shared/data/query';
	import type { Row } from '../../../shared/data/rows';
	import { editFilters, optionsOf } from '../../../shared/data/settings';
	import ChartView from '../../chart/components/ChartView.svelte';
	import type { Database } from '../database';
	import { editChart, editView } from '../edits';
	import { addViewMenu, allFields, moreMenu, showBelow, sortMenu, viewMenu } from '../menus';
	import type { Target } from '../menus';
	import { TextModal } from '../modals';
	import { fieldOf, typeOf } from '../schema';
	import type { ViewDef } from '../schema';
	import DbBoard from './DbBoard.svelte';
	import DbTable from './DbTable.svelte';

	let { db, link, missing, startView, shown, charts, onShow, onStart, onOpen, onOpenLink, onLeave, onEditSource }: {
		db: Database;
		/** The note of the database, when it is not in this block. */
		link: string | null;
		missing: Readable<boolean>;
		/** The `view:` of the block. */
		startView: Readable<string | undefined>;
		/** The tab that was open when the block was drawn before. */
		shown: string | undefined;
		/** False when the charts feature is off. */
		charts: boolean;
		onShow: (view: string) => void;
		/** Writes `view:` in the block. */
		onStart?: (view: string) => void;
		onOpen: (row: Row, newTab: boolean) => void;
		onOpenLink: (note: string, row: Row, e: MouseEvent) => void;
		onLeave?: (direction: 'up' | 'down') => void;
		onEditSource?: () => void;
	} = $props();

	// The database of a block does not change. A block that points elsewhere is drawn again.
	// svelte-ignore state_referenced_locally
	const { settings, rows: allRows } = db;
	// svelte-ignore state_referenced_locally
	let active = $state(shown);
	let filtering = $state(false);
	let table = $state<DbTable>();

	const config = $derived($settings.config);
	const view = $derived(config?.views.find((v) => v.name === (active ?? $startView)) ?? config?.views[0]);
	const target = $derived<Target | null>(config && view ? { db, config, view, rows: $allRows } : null);
	const fields = $derived(config ? allFields(config) : []);

	const rows = $derived.by(() => {
		if (!config || !view) return [];
		const filtered = filterRows($allRows, view.filters, typeOf(config.fields));
		const field = view.sort && fieldOf(config.fields, view.sort.field);
		if (!view.sort || !field) return filtered;
		return sortRows(filtered, view.sort, field.type, optionsOf(field, $allRows).map((o) => o.name));
	});
	const sortLabel = $derived(view?.sort && config ? fieldOf(config.fields, view.sort.field)?.label : undefined);

	function show(name: string) {
		active = name;
		onShow(name);
	}

	function openTabMenu(e: MouseEvent, tab: ViewDef) {
		e.preventDefault();
		e.stopPropagation();
		if (target) viewMenu({ ...target, view: tab }, show, onStart && (() => onStart(tab.name))).showAtMouseEvent(e);
	}

	/** Boards and charts have no cell to type the name in. */
	function askNewRow(values: Record<string, unknown> = {}) {
		if (!target) return;
		const { view: current } = target;
		new TextModal(db.app, 'New row', '', 'Add row', (name) => void db.addRow(current, values, name)).open();
	}

	async function addRow() {
		if (!target) return;
		if (target.view.type !== 'table') {
			askNewRow();
			return;
		}
		const path = await db.addRow(target.view);
		if (path) await table?.showNewRow(path);
	}

	function onKeydown(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		if (el.matches('input:not([type=checkbox]), textarea, select') || !(e.ctrlKey || e.metaKey) || e.altKey) return;
		const key = e.key.toLowerCase();
		if (key !== 'z' && key !== 'y') return;
		e.preventDefault();
		e.stopPropagation();
		void (key === 'y' || e.shiftKey ? db.redo() : db.undo());
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="dp-db" onkeydown={onKeydown}>
	{#if target && config && view}
		<div class="dp-db-bar">
			<div class="dp-db-tabs" role="tablist" aria-label="Views">
				{#each config.views as tab (tab.index)}
					<button type="button" role="tab" class:is-on={tab.index === view.index} aria-selected={tab.index === view.index}
						onclick={() => show(tab.name)} oncontextmenu={(e) => openTabMenu(e, tab)}>{tab.name}</button>
				{/each}
				<button type="button" aria-label="Add view"
					onclick={(e) => showBelow(addViewMenu(target, charts ? ['table', 'board', 'chart'] : ['table', 'board'], show), e.currentTarget)}>+</button>
			</div>
			<div class="dp-db-tools">
				{#if view.type !== 'chart'}
					<button type="button" class="dp-db-tool" onclick={(e) => showBelow(sortMenu(target), e.currentTarget)}>
						{sortLabel ? `Sort: ${sortLabel} ${view.sort?.direction === 'desc' ? '↓' : '↑'}` : 'Sort'}</button>
				{/if}
				<button type="button" class="dp-db-tool" class:is-on={view.filters.length > 0} aria-expanded={filtering}
					onclick={() => (filtering = !filtering)}>Filter{view.filters.length ? `: ${view.filters.length}` : ''}</button>
				<button type="button" class="dp-db-tool" aria-label="More options"
					onclick={(e) => showBelow(moreMenu(target, onEditSource), e.currentTarget)}>⋯</button>
				<button type="button" class="mod-cta dp-db-new" onclick={() => void addRow()}>+ New</button>
			</div>
		</div>
		{#if filtering}
			<div class="dp-db-filters">
				<Filters filters={view.filters} {fields} rows={$allRows}
					onEdit={(edit) => db.change(editView(view, (raw) => editFilters(raw, edit)))} />
			</div>
		{/if}

		{#if view.type === 'board'}
			<DbBoard {target} {rows} {onOpen} {onOpenLink} {onLeave} onNew={askNewRow} />
		{:else if view.type === 'chart'}
			<div class="dp-db-chart">
				{#if charts}
					<ChartView raw={view.chart} {rows} {fields} inDatabase {onLeave}
						onChange={(edit) => db.change(editChart(view, edit))} />
				{:else}
					<p>Charts are turned off in the settings of Dynamic Pages.</p>
				{/if}
			</div>
		{:else}
			{#key view.index}
				<DbTable bind:this={table} {target} {rows} {onOpen} {onOpenLink} {onLeave} {onEditSource} />
			{/key}
		{/if}
		<div class="dp-db-count">
			{rows.length === $allRows.length ? '' : `${rows.length} of `}{$allRows.length} {$allRows.length === 1 ? 'row' : 'rows'}
		</div>
	{:else if $settings.error || $missing}
		<div class="dp-db-problem">
			<p>{$settings.error ?? `There is no database in the note "${link}".`}</p>
			{#if onEditSource}<button type="button" data-dp-nav onclick={onEditSource}>Edit source</button>{/if}
		</div>
	{/if}
</div>

<style>
	.dp-db {
		position: relative;
		margin: var(--size-4-2) 0;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		color: var(--text-normal);
		font-family: var(--font-interface);
		font-size: var(--font-ui-small);
		line-height: 1.45;
		white-space: normal;
	}
	.dp-db-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--size-4-2);
		padding: var(--size-4-2);
		border-bottom: 1px solid var(--background-modifier-border);
	}
	.dp-db-tabs, .dp-db-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
	.dp-db-bar button {
		height: 28px;
		padding: 0 12px;
		box-shadow: none;
		font-size: var(--font-ui-small);
	}
	.dp-db-tabs button { background: transparent; color: var(--text-muted); }
	.dp-db-tabs button:hover { background: var(--background-modifier-hover); }
	.dp-db-tabs button.is-on {
		background: color-mix(in srgb, var(--interactive-accent) 25%, transparent);
		color: var(--text-normal);
		font-weight: var(--font-medium);
	}
	.dp-db-tool { border: 1px solid var(--background-modifier-border); background: transparent; }
	.dp-db-tool:hover { background: var(--background-modifier-hover); }
	.dp-db-tool.is-on { border-color: var(--interactive-accent); }
	.dp-db-filters { padding: var(--size-4-3); border-bottom: 1px solid var(--background-modifier-border); }
	.dp-db-chart { padding: var(--size-4-3) var(--size-4-4); }
	.dp-db-count {
		padding: 0 var(--size-4-3) var(--size-4-2);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		text-align: right;
	}
	.dp-db-problem { padding: var(--size-4-3) var(--size-4-4); color: var(--text-muted); }
	.dp-db-problem p { margin: 0 0 var(--size-4-2); }
</style>

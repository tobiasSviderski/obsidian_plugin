<script lang="ts">
	import { COLORS, cssColor } from '../../../shared/colors';
	import { SUMMARIES } from '../../../shared/data/query';
	import type { DataRow } from '../../../shared/data/query';
	import { PERIODS } from '../../../shared/data/query';
	import { assign, editFilters } from '../../../shared/data/settings';
	import type { FieldDef, Raw } from '../../../shared/data/settings';
	import Filters from '../../../shared/components/Filters.svelte';
	import { CHART_TYPES, chartData, chartTitle, defaultGroup, parseChart, valueLabel } from '../model';
	import ChartPlot from './ChartPlot.svelte';

	let { raw, rows, fields, sourceName, inDatabase = false, onChange, onPickSource, onLeave, onEditSource }: {
		raw: Raw;
		rows: DataRow[];
		fields: FieldDef[];
		sourceName?: string;
		/** A tab of a database, which has its own filters above. */
		inDatabase?: boolean;
		onChange?: (edit: (raw: Raw) => void) => void;
		onPickSource?: () => void;
		onLeave?: (direction: 'up' | 'down') => void;
		onEditSource?: () => void;
	} = $props();

	const settings = $derived(parseChart(raw));
	const group = $derived(settings.group ?? defaultGroup(fields));
	const groupField = $derived(fields.find((f) => f.key === group));
	const numbers = $derived(fields.filter((f) => f.type === 'number'));
	const data = $derived(chartData(rows, settings, fields));
	const title = $derived(chartTitle(settings, fields));
	const missing = $derived([settings.group, settings.value].find((key) => key && !fields.some((f) => f.key === key)));

	let panel = $state(false);

	const set = (change: object) => onChange?.((target) => assign(target, change));
	const name = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

	function setValue(value: string) {
		if (!value) set({ value: undefined, summary: undefined });
		else set({ value, summary: settings.summary === 'count' ? 'sum' : settings.summary });
	}
</script>

<div class="dp-chart" class:is-framed={!inDatabase}>
	<div class="dp-chart-main">
		<div class="dp-chart-bar">
			<span class="dp-chart-title">{title}</span>
			{#if onChange}
				<div class="dp-chart-types" role="group" aria-label="Chart type">
					{#each CHART_TYPES as type (type)}
						<button type="button" class:is-on={type === settings.type} aria-pressed={type === settings.type}
							onclick={() => set({ type })}>{name(type)}</button>
					{/each}
					<button type="button" class:is-on={panel} aria-expanded={panel} onclick={() => (panel = !panel)}>Settings</button>
				</div>
			{/if}
		</div>
		{#if missing}
			<p class="dp-chart-note">There is no field "{missing}" here. Choose another one in the settings.</p>
		{:else if data.points.length}
			<ChartPlot type={settings.type} points={data.points} color={settings.color} unit={valueLabel(settings, fields)}
				{title} {onLeave} />
			{#if data.left}<p class="dp-chart-note">{data.left} more groups are not shown. A filter can help.</p>{/if}
		{:else}
			<p class="dp-chart-note">Nothing to show{settings.filters.length ? ' with these filters' : ' yet'}.</p>
		{/if}
	</div>

	{#if panel && onChange}
		<div class="dp-chart-panel" role="group" aria-label="Chart settings">
			<label>Title
				<input type="text" value={settings.title ?? ''} placeholder={chartTitle({ ...settings, title: undefined }, fields)}
					onchange={(e) => set({ title: e.currentTarget.value.trim() || undefined })} />
			</label>
			{#if onPickSource}
				<div class="dp-chart-field">Source
					<button type="button" class="dp-chart-source" onclick={onPickSource}>{sourceName}</button>
				</div>
			{/if}
			<label>Group by
				<select class="dropdown" value={group} onchange={(e) => set({ group: e.currentTarget.value })}>
					{#each fields as field (field.key)}<option value={field.key}>{field.label}</option>{/each}
				</select>
			</label>
			{#if groupField?.type === 'date'}
				<label>Dates per
					<select class="dropdown" value={settings.by} onchange={(e) => set({ by: e.currentTarget.value })}>
						{#each PERIODS as period (period)}<option value={period}>{name(period)}</option>{/each}
					</select>
				</label>
			{/if}
			<label>Value
				<select class="dropdown" value={settings.value ?? ''} onchange={(e) => setValue(e.currentTarget.value)}>
					<option value="">Number of rows</option>
					{#each numbers as field (field.key)}<option value={field.key}>{field.label}</option>{/each}
				</select>
			</label>
			{#if settings.value}
				<label>Show
					<select class="dropdown" value={settings.summary} onchange={(e) => set({ summary: e.currentTarget.value })}>
						{#each SUMMARIES as summary (summary)}<option value={summary}>{name(summary)}</option>{/each}
					</select>
				</label>
			{/if}
			{#if !inDatabase}
				<div class="dp-chart-field">Filter
					<Filters filters={settings.filters} {fields} {rows} narrow
						onEdit={(edit) => onChange((target) => editFilters(target, edit))} />
				</div>
			{/if}
			{#if settings.type !== 'pie'}
				<div class="dp-chart-field">Colour
					<div class="dp-chart-colors">
						{#each COLORS as color (color)}
							<button type="button" class:is-on={color === settings.color} aria-label={name(color)}
								aria-pressed={color === settings.color} style:background={cssColor(color)}
								onclick={() => set({ color })}></button>
						{/each}
					</div>
				</div>
			{/if}
			{#if onEditSource}<button type="button" class="dp-chart-edit" onclick={onEditSource}>Edit source</button>{/if}
		</div>
	{/if}
</div>

<style>
	.dp-chart {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--size-4-4);
		color: var(--text-normal);
		font-family: var(--font-interface);
		font-size: var(--font-ui-small);
		white-space: normal;
	}
	.dp-chart.is-framed { margin: var(--size-4-2) 0; }
	.dp-chart-main {
		flex: 1 1 340px;
		min-width: 0;
	}
	.is-framed .dp-chart-main, .dp-chart-panel {
		padding: var(--size-4-3) var(--size-4-4);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
	}
	.dp-chart-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--size-4-2);
	}
	.dp-chart-title {
		font-size: var(--font-ui-medium);
		font-weight: var(--font-semibold);
	}
	.dp-chart-types { display: flex; gap: 2px; }
	.dp-chart-types button {
		height: 26px;
		padding: 0 10px;
		border: none;
		background: transparent;
		box-shadow: none;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}
	.dp-chart-types button:hover { background: var(--background-modifier-hover); }
	.dp-chart-types button.is-on {
		background: color-mix(in srgb, var(--interactive-accent) 25%, transparent);
		color: var(--text-normal);
	}
	.dp-chart-note { margin: var(--size-4-4) 0; color: var(--text-muted); }
	.dp-chart-panel {
		display: flex;
		flex: 0 1 220px;
		flex-direction: column;
		gap: var(--size-4-3);
		min-width: 200px;
		background: var(--background-secondary);
	}
	.dp-chart-panel :is(label, .dp-chart-field) {
		display: flex;
		flex-direction: column;
		gap: var(--size-4-1);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}
	.dp-chart-panel :is(input, select) { width: 100%; }
	.dp-chart-source { justify-content: flex-start; overflow: hidden; text-overflow: ellipsis; }
	.dp-chart-colors { display: flex; flex-wrap: wrap; gap: 6px; }
	.dp-chart-colors button {
		width: 22px;
		height: 22px;
		padding: 0;
		border-radius: var(--radius-s);
		box-shadow: none;
	}
	.dp-chart-colors button.is-on { outline: 2px solid var(--text-normal); outline-offset: 1px; }
	.dp-chart-edit { color: var(--text-muted); }
</style>

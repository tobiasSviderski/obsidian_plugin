<script lang="ts">
	import type { Readable } from 'svelte/store';
	import type { Raw } from '../../../shared/data/settings';
	import type { ChartSource } from '../source';
	import ChartView from './ChartView.svelte';

	let { config, source, isLinked, onChange, onPickSource, onLeave, onEditSource, onUndo, onRedo }: {
		config: Readable<{ raw: Raw; error: string | null }>;
		source: ChartSource;
		/** Reads a database, not a table. */
		isLinked: boolean;
		onChange?: (edit: (raw: Raw) => void) => void;
		onPickSource?: () => void;
		onLeave?: (direction: 'up' | 'down') => void;
		onEditSource?: () => void;
		onUndo?: () => void;
		onRedo?: () => void;
	} = $props();

	// A chart with another source is drawn again, so this one stays the same.
	// svelte-ignore state_referenced_locally
	const { input, name } = source;

	function onKeydown(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		if (el.matches('input, textarea') || !(e.ctrlKey || e.metaKey) || e.altKey) return;
		const key = e.key.toLowerCase();
		const run = key === 'y' || (key === 'z' && e.shiftKey) ? onRedo : key === 'z' ? onUndo : undefined;
		if (!run) return;
		e.preventDefault();
		e.stopPropagation();
		run();
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div onkeydown={onKeydown}>
	{#if $config.error}
		<div class="dp-chart-empty">
			<p>{$config.error}</p>
			{#if onEditSource}<button type="button" data-dp-nav onclick={onEditSource}>Edit source</button>{/if}
		</div>
	{:else if $input.state === 'ready'}
		<ChartView raw={$config.raw} rows={$input.rows} fields={$input.fields} sourceName={name}
			{onChange} {onPickSource} {onLeave} {onEditSource} />
	{:else if $input.state === 'none'}
		<div class="dp-chart-empty">
			<p>{isLinked ? `There is no database in the note "${name}".` : 'Choose a database, or put the chart directly under a table.'}</p>
			{#if onPickSource}<button type="button" data-dp-nav onclick={onPickSource}>Choose a database</button>{/if}
			{#if onEditSource}<button type="button" onclick={onEditSource}>Edit source</button>{/if}
		</div>
	{/if}
</div>

<style>
	.dp-chart-empty {
		margin: var(--size-4-2) 0;
		padding: var(--size-4-4);
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-m);
		color: var(--text-muted);
		font-family: var(--font-interface);
		font-size: var(--font-ui-small);
	}
	.dp-chart-empty p { margin: 0 0 var(--size-4-2); }
</style>

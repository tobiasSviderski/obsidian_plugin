<script lang="ts">
	import { cssColor } from '../../../shared/colors';
	import type { Color } from '../../../shared/colors';
	import { toList, toText } from '../../../shared/data/query';
	import type { FieldType } from '../../../shared/data/query';
	import { piecesOf, showValue } from '../cells';

	let { value, type, colors, onOpenLink }: {
		value: unknown;
		type: FieldType;
		/** Colours of the options of a select field. */
		colors?: Map<string, Color>;
		onOpenLink: (note: string, e: MouseEvent) => void;
	} = $props();

	const items = $derived(toList(value));

	function open(e: MouseEvent, note: string) {
		e.preventDefault();
		e.stopPropagation();
		onOpenLink(note, e);
	}
</script>

{#if type === 'select'}
	<span class="dp-chips">
		{#each items as item, i (i)}
			<span class="dp-chip" style:--dp-chip={cssColor(colors?.get(toText(item)) ?? 'gray')}>{toText(item)}</span>
		{/each}
	</span>
{:else}
	{#each items as item, i (i)}{#if i > 0}{', '}{/if}{#each piecesOf(showValue(item, type)) as piece, p (p)}{#if piece.note}<a
		class="internal-link" href={piece.note} tabindex="-1" onclick={(e) => open(e, piece.note ?? '')}>{piece.text}</a>{:else if piece.url}<a
		class="external-link" href={piece.url} tabindex="-1" target="_blank" rel="noopener"
		onclick={(e) => e.stopPropagation()}>{piece.text}</a>{:else}{piece.text}{/if}{/each}{/each}
{/if}

<style>
	.dp-chips { display: flex; flex-wrap: wrap; gap: 4px; min-width: min-content; }
	a { white-space: normal; word-break: normal; overflow-wrap: break-word; }
</style>

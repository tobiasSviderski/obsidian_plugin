<script lang="ts">
	import type { Snippet } from 'svelte';

	let { open, draft = $bindable(), unchanged, isDate = false, label, inline = false, onDone, children }: {
		open: boolean;
		draft: string;
		/** What the draft was before typing. */
		unchanged: string;
		isDate?: boolean;
		label: string;
		/** Only as wide as the text, so it follows the alignment of the cell. */
		inline?: boolean;
		/** The input lost the focus. */
		onDone: () => void;
		/** What the cell shows. */
		children: Snippet;
	} = $props();

	function focusInput(input: HTMLInputElement | HTMLTextAreaElement) {
		input.focus();
		if (input.type !== 'date') input.setSelectionRange(input.value.length, input.value.length);
	}
</script>

<!-- The input lies exactly over the hidden text, so opening a cell moves nothing. -->
<div class="dp-cell" class:is-inline={inline}>
	<span class:is-hidden={open}>{@render children()}</span>
	{#if open}
		<!-- Lets the cell grow with the typed text. -->
		{#if draft !== unchanged}<span class="dp-cell-draft is-hidden">{draft}</span>{/if}
		{#if isDate}
			<input class="dp-cell-input" type="date" aria-label={label}
				value={draft} oninput={(e) => (draft = e.currentTarget.value)}
				use:focusInput onblur={onDone} />
		{:else}
			<!-- Up to 1.12, Obsidian takes the focus away on Escape, except from an input or something with contenteditable. -->
			<textarea contenteditable="true" class="dp-cell-input" rows="1" aria-label={label}
				value={draft} oninput={(e) => (draft = e.currentTarget.value)}
				use:focusInput onblur={onDone}></textarea>
		{/if}
	{/if}
</div>

<style>
	/* The text and the draft share one grid cell, so the bigger one sets the size. */
	.dp-cell {
		position: relative;
		display: grid;
		grid-template-columns: minmax(min-content, 1fr);
		min-width: 1em;
		min-height: 1lh;
	}
	.dp-cell.is-inline {
		display: inline-grid;
		grid-template-columns: auto;
		vertical-align: middle;
	}
	.dp-cell > span {
		grid-area: 1 / 1;
		min-width: 0;
	}
	.dp-cell-draft { white-space: pre-wrap; }
	.is-hidden { visibility: hidden; }
	.dp-cell .dp-cell-input, .dp-cell .dp-cell-input:is(:hover, :focus) {
		position: absolute;
		inset: 0;
		width: 100%;
		min-width: 0;
		height: 100%;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: none;
		border-radius: 0;
		background: transparent;
		box-shadow: none;
		color: inherit;
		font: inherit;
		text-align: inherit;
		resize: none;
		overflow: hidden;
	}
</style>

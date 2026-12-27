<script lang="ts">
	import type { Readable } from 'svelte/store';
	import { drawIcon } from '../cover-modals';
	import type { CoverData } from '../covers';

	let { data, onPickCover, onPickIcon, onMove }: {
		data: Readable<CoverData>;
		onPickCover: () => void;
		onPickIcon: () => void;
		onMove: (position: number) => void;
	} = $props();

	let moving = $state<number | null>(null); // the position while repositioning
	let failed = $state<string | null>(null); // a picture that did not load
	const position = $derived(moving ?? $data.position);
	const image = $derived($data.image !== failed ? $data.image : null);

	// The cover goes past the text margins, to the edges of the pane.
	let bleed = $state({ left: 0, top: 0, width: 0 });

	function fillPane(el: HTMLElement) {
		const pane = el.closest<HTMLElement>('.cm-scroller, .markdown-preview-view');
		const host = el.parentElement;
		if (!pane || !host) return;
		const measure = () => {
			if (!pane.clientWidth) return; // hidden
			const left = host.getBoundingClientRect().left - pane.getBoundingClientRect().left + pane.scrollLeft;
			bleed = { left: -left, top: -parseFloat(getComputedStyle(pane).paddingTop), width: pane.clientWidth };
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(pane);
		observer.observe(host);
		return { destroy: () => observer.disconnect() };
	}

	function startDrag(e: PointerEvent) {
		if (moving === null || e.button !== 0) return;
		e.preventDefault();
		const img = e.currentTarget as HTMLImageElement;
		const start = e.clientY;
		const before = moving;
		// How much of the picture is cut off at the top and bottom together.
		const scale = Math.max(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight);
		const hidden = img.naturalHeight * scale - img.clientHeight;
		if (!(hidden > 0)) return;
		img.setPointerCapture(e.pointerId);

		const move = (ev: PointerEvent) => {
			moving = Math.min(100, Math.max(0, before - ((ev.clientY - start) / hidden) * 100));
		};
		const stop = () => {
			img.removeEventListener('pointermove', move);
			img.removeEventListener('pointerup', stop);
			img.removeEventListener('pointercancel', stop);
		};
		img.addEventListener('pointermove', move);
		img.addEventListener('pointerup', stop);
		img.addEventListener('pointercancel', stop);
	}

	function saveMove() {
		if (moving !== null) onMove(Math.round(moving));
		moving = null;
	}

	function icon(el: HTMLElement, name: string) {
		drawIcon(el, name);
		return { update: (next: string) => drawIcon(el, next) };
	}
</script>

{#if image}
	<div class="dp-cover" class:is-moving={moving !== null} use:fillPane
		style:width={bleed.width ? `${bleed.width}px` : undefined}
		style:margin-left={`${bleed.left}px`} style:margin-top={`${bleed.top}px`}>
		<img src={image} alt="" draggable="false" style:object-position={`50% ${position}%`}
			onpointerdown={startDrag} onerror={() => (failed = $data.image)} />
		<div class="dp-cover-buttons">
			{#if moving === null}
				<button type="button" onclick={onPickCover}>Change cover</button>
				<button type="button" onclick={() => (moving = $data.position)}>Reposition</button>
			{:else}
				<span>Drag the image</span>
				<button type="button" onclick={() => (moving = null)}>Cancel</button>
				<button type="button" class="mod-cta" onclick={saveMove}>Save</button>
			{/if}
		</div>
	</div>
{/if}
{#if $data.icon}
	<button type="button" class="dp-page-icon" class:on-cover={image !== null} aria-label="Change icon"
		onclick={onPickIcon} use:icon={$data.icon}></button>
{/if}

<style>
	.dp-cover {
		position: relative;
		height: 200px;
		margin-bottom: var(--size-4-6);
	}
	img {
		display: block;
		width: 100%;
		max-width: none;
		height: 100%;
		margin: 0;
		border-radius: 0;
		object-fit: cover;
		cursor: default;
	}
	.is-moving img {
		cursor: grab;
		touch-action: none;
	}
	.is-moving img:active { cursor: grabbing; }
	.dp-cover-buttons {
		position: absolute;
		top: var(--size-4-3);
		right: var(--size-4-4);
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
		opacity: 0;
		transition: opacity 100ms;
	}
	.dp-cover:is(:hover, :focus-within, .is-moving) .dp-cover-buttons { opacity: 1; }
	@media (hover: none) {
		.dp-cover-buttons { opacity: 1; }
	}
	/* Always light on dark, because they lie on a picture. */
	.dp-cover-buttons :is(button:not(.mod-cta), span) {
		height: auto;
		padding: var(--size-4-1) var(--size-4-2);
		border: none;
		border-radius: var(--radius-s);
		background: rgb(0 0 0 / 65%);
		box-shadow: none;
		color: white;
		font-size: var(--font-ui-small);
	}
	.dp-cover-buttons button:not(.mod-cta) { cursor: pointer; }
	.dp-cover-buttons button:not(.mod-cta):hover { background: rgb(0 0 0 / 85%); }
	.dp-cover-buttons .mod-cta {
		height: auto;
		padding: var(--size-4-1) var(--size-4-2);
		font-size: var(--font-ui-small);
	}
	.dp-page-icon, .dp-page-icon:hover {
		--icon-size: 32px;
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 60px;
		height: 60px;
		margin-bottom: var(--size-4-3);
		padding: 0;
		border: 1px solid var(--background-modifier-border);
		border-radius: var(--radius-l);
		background: var(--background-secondary);
		box-shadow: none;
		color: var(--text-accent);
		font-size: 34px;
		line-height: 1;
		cursor: pointer;
	}
	.dp-page-icon.on-cover { margin-top: -54px; }
</style>

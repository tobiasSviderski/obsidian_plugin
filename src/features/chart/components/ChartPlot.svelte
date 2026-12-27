<script lang="ts">
	import { scaleBand, scaleLinear } from 'd3-scale';
	import { arc, line, pie } from 'd3-shape';
	import type { PieArcDatum } from 'd3-shape';
	import { cssColor } from '../../../shared/colors';
	import type { Color } from '../../../shared/colors';
	import { showNumber } from '../../../shared/values';
	import type { ChartType, Point } from '../model';

	let { type, points, color, unit, title, onLeave }: {
		type: ChartType;
		points: Point[];
		color: Color;
		/** What the values are, for the tooltip. */
		unit: string;
		title: string;
		onLeave?: (direction: 'up' | 'down') => void;
	} = $props();

	const HEIGHT = 260;
	const TOP = 30; // room for the tooltip
	const BOTTOM = 26;
	const RADIUS = 100;

	let width = $state(600);
	let active = $state<number | null>(null);

	const current = $derived(active === null ? undefined : points[active]);

	// --- Bars and lines ---

	const values = $derived(points.map((p) => p.value ?? 0));
	const compact = $derived(Math.max(...values.map(Math.abs), 0) >= 10000);
	const y = $derived(
		scaleLinear([Math.min(0, ...values), Math.max(0, ...values) || 1], [HEIGHT - BOTTOM, TOP]).nice(5));
	const ticks = $derived(y.ticks(5));
	const tickText = (value: number) =>
		(compact ? value.toLocaleString(undefined, { notation: 'compact' }) : showNumber(value));
	const left = $derived(Math.max(...ticks.map((t) => tickText(t).length)) * 7 + 12);
	const x = $derived(
		scaleBand(points.map((p) => p.key), [left, Math.max(left + 40, width)]).paddingInner(0.35).paddingOuter(0.2));
	const barWidth = $derived(Math.max(1, Math.min(56, x.bandwidth())));
	const centre = (point: Point) => (x(point.key) ?? 0) + x.bandwidth() / 2;

	/** Rounded at the end, square on the baseline. */
	function bar(point: Point): string {
		const value = point.value ?? 0;
		const from = y(0);
		const to = y(value);
		const start = centre(point) - barWidth / 2;
		const r = Math.min(4, barWidth / 2, Math.abs(to - from));
		const turn = value < 0 ? -r : r;
		return `M${start},${from}V${to + turn}q0,${-turn} ${r},${-turn}h${barWidth - 2 * r}q${r},0 ${r},${turn}V${from}Z`;
	}

	const path = $derived(
		line<Point>().defined((p) => p.value !== null).x(centre).y((p) => y(p.value ?? 0))(points) ?? '');

	// Not every label fits when there are many.
	const longest = $derived(Math.min(16, Math.max(1, ...points.map((p) => p.label.length))));
	const labelWidth = $derived(Math.min(longest * 6.5 + 10, 116));
	const every = $derived(Math.max(1, Math.ceil(labelWidth / Math.max(1, x.step()))));
	const cut = (text: string) => (text.length > 16 ? `${text.slice(0, 15)}…` : text);

	// --- Pie ---

	const total = $derived(values.reduce((a, b) => a + b, 0));
	const slices = $derived(pie<Point>().value((p) => p.value ?? 0).sort(null)(points));
	const slicePath = arc<PieArcDatum<Point>>().innerRadius(0).outerRadius(RADIUS);
	const share = (point: Point) =>
		((point.value ?? 0) / (total || 1)).toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 });

	// --- Tooltip and keyboard ---

	const tip = $derived.by(() => {
		if (!current || active === null) return null;
		if (type !== 'pie') {
			const at = Math.min(centre(current), Math.max(0, width - 60));
			return { x: Math.max(60, at), y: Math.min(y(current.value ?? 0), y(0)) - 8 };
		}
		const slice = slices[active];
		if (!slice) return null;
		const [cx, cy] = slicePath.centroid(slice);
		return { x: RADIUS + 4 + cx, y: RADIUS + TOP + cy };
	});

	function onKeydown(e: KeyboardEvent) {
		const last = points.length - 1;
		if (e.key === 'ArrowRight') active = active === null ? 0 : Math.min(last, active + 1);
		else if (e.key === 'ArrowLeft') active = active === null ? last : Math.max(0, active - 1);
		else if (e.key === 'Escape') active = null;
		else if (e.key === 'ArrowUp' && onLeave) onLeave('up');
		else if (e.key === 'ArrowDown' && onLeave) onLeave('down');
		else return;
		e.preventDefault();
		e.stopPropagation();
	}

	/** The nearest point, so the mouse does not have to be on the mark. */
	function onMove(e: PointerEvent) {
		const box = (e.currentTarget as SVGElement).getBoundingClientRect();
		const index = Math.floor((e.clientX - box.left - left) / Math.max(1, (box.width - left) / points.length));
		active = index >= 0 && index < points.length ? index : null;
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="dp-plot" class:is-pie={type === 'pie'} role="group" aria-label={title} tabindex="0" data-dp-nav
	bind:clientWidth={width} onkeydown={onKeydown} onblur={() => (active = null)}
	onpointerleave={() => (active = null)}>
	{#if type === 'pie'}
		<svg class="dp-pie" width={RADIUS * 2 + 8} height={RADIUS * 2 + TOP + 8} aria-hidden="true">
			<g transform="translate({RADIUS + 4},{RADIUS + TOP})">
				{#each slices as slice, i (slice.data.key)}
					<path d={slicePath(slice)} role="presentation" class:is-dim={active !== null && active !== i}
						fill={cssColor(slice.data.color ?? 'gray')} onpointerenter={() => (active = i)} />
				{/each}
			</g>
		</svg>
		<ul class="dp-legend">
			{#each points as point, i (point.key)}
				<li class:is-dim={active !== null && active !== i} onpointerenter={() => (active = i)}>
					<span class="dp-legend-mark" style:background={cssColor(point.color ?? 'gray')}></span>
					<span class="dp-legend-name">{point.name}</span>
					<span class="dp-legend-value">{showNumber(point.value ?? 0)}</span>
					<span class="dp-legend-share">{share(point)}</span>
				</li>
			{/each}
		</ul>
	{:else}
		<svg {width} height={HEIGHT} aria-hidden="true" role="presentation" onpointermove={onMove}>
			{#each ticks as tick (tick)}
				<line class="dp-grid" class:is-base={tick === 0} x1={left} x2={width} y1={y(tick)} y2={y(tick)} />
				<text class="dp-tick" x={left - 8} y={y(tick)} dy="0.32em" text-anchor="end">{tickText(tick)}</text>
			{/each}
			{#each points as point, i (point.key)}
				{#if i % every === 0}
					<text class="dp-tick" x={centre(point)} y={HEIGHT - 8} text-anchor="middle">{cut(point.label)}</text>
				{/if}
				{#if type === 'bar' && point.value}
					<path class="dp-bar" class:is-active={i === active} d={bar(point)} fill={cssColor(color)} />
				{/if}
			{/each}
			{#if type === 'line'}
				{#if current}<line class="dp-cross" x1={centre(current)} x2={centre(current)} y1={TOP} y2={HEIGHT - BOTTOM} />{/if}
				<path class="dp-line" d={path} stroke={cssColor(color)} />
				{#each points as point, i (point.key)}
					<!-- With many points, only the one under the mouse. -->
					{#if point.value !== null && (i === active || points.length <= 40)}
						<circle class="dp-dot" cx={centre(point)} cy={y(point.value)} r={i === active ? 5.5 : 4} fill={cssColor(color)} />
					{/if}
				{/each}
			{/if}
		</svg>
	{/if}

	{#if current && tip}
		<div class="dp-tip" role="status" style:left="{tip.x}px" style:top="{tip.y}px">
			<strong>{current.value === null ? 'No numbers' : showNumber(Number(current.value.toFixed(2)))}</strong>
			<span>{current.name}{type === 'pie' ? ` · ${share(current)}` : ''}</span>
		</div>
	{/if}

	<!-- The same numbers for screen readers. -->
	<table class="dp-hidden-table">
		<caption>{title}</caption>
		<tbody>
			<tr><th scope="col">Group</th><th scope="col">{unit}</th></tr>
			{#each points as point (point.key)}
				<tr><th scope="row">{point.name}</th><td>{point.value ?? ''}</td></tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.dp-plot {
		position: relative;
		min-width: 0;
		border-radius: var(--radius-s);
	}
	.dp-plot:focus { outline: none; }
	.dp-plot:focus-visible { outline: 2px solid var(--interactive-accent); }
	.dp-plot.is-pie {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-6);
	}
	svg { display: block; overflow: visible; }
	.dp-pie { flex: none; }
	.dp-pie path {
		stroke: var(--background-primary);
		stroke-width: 2px;
	}
	.dp-pie path, .dp-legend li { transition: opacity 100ms; }
	.is-dim { opacity: 0.45; }
	.dp-grid {
		stroke: var(--background-modifier-border);
		stroke-width: 1px;
		shape-rendering: crispedges;
	}
	.dp-grid.is-base { stroke: var(--background-modifier-border-hover); }
	.dp-tick {
		fill: var(--text-muted);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}
	.dp-bar.is-active { filter: brightness(1.2); }
	.dp-cross { stroke: var(--text-faint); stroke-width: 1px; }
	.dp-line {
		fill: none;
		stroke-width: 2px;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.dp-dot { stroke: var(--background-primary); stroke-width: 2px; }
	.dp-legend {
		display: grid;
		flex: 1 1 200px;
		gap: var(--size-4-1);
		max-width: 340px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.dp-legend li {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
		margin: 0;
		font-size: var(--font-ui-small);
	}
	.dp-legend-mark {
		flex: none;
		width: 10px;
		height: 10px;
		border-radius: 2px;
	}
	.dp-legend-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dp-legend-value { font-variant-numeric: tabular-nums; }
	.dp-legend-share {
		width: 4em;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
	.dp-tip {
		position: absolute;
		z-index: 1;
		display: flex;
		gap: var(--size-4-2);
		align-items: baseline;
		transform: translate(-50%, -100%);
		padding: 3px 8px;
		border: 1px solid var(--background-modifier-border-hover);
		border-radius: var(--radius-s);
		background: var(--background-primary);
		box-shadow: var(--shadow-s);
		font-size: var(--font-ui-smaller);
		line-height: 1.5;
		white-space: nowrap;
		pointer-events: none;
	}
	.dp-tip span { color: var(--text-muted); }
	.dp-hidden-table {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>

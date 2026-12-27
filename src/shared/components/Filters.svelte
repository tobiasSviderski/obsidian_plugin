<script lang="ts">
	import { isEmpty, needsValue, operatorsOf, toList, toText } from '../data/query';
	import type { DataRow, FieldType, Operator } from '../data/query';
	import { optionsOf } from '../data/settings';
	import type { FieldDef, FilterEdit, SavedFilter } from '../data/settings';
	import { cssColor } from '../colors';

	let { filters, fields, rows, narrow = false, onEdit }: {
		filters: SavedFilter[];
		fields: FieldDef[];
		/** All rows, for the values to choose from. */
		rows: DataRow[];
		/** Puts the parts of a filter under each other. */
		narrow?: boolean;
		onEdit: (edit: FilterEdit) => void;
	} = $props();

	const DATE_WORDS: Partial<Record<Operator, string>> = {
		'>': 'is after', '>=': 'is on or after', '<': 'is before', '<=': 'is on or before',
	};
	const wordFor = (op: Operator, type: FieldType) => (type === 'date' ? DATE_WORDS[op] : undefined) ?? op;
	const hasOptions = (field: FieldDef) => field.type === 'select' || field.type === 'link';
	const defaultValue = (type: FieldType) => (type === 'checkbox' ? true : undefined);

	const first = (type: FieldType) => operatorsOf(type)[0] ?? 'is';

	function add() {
		const field = fields.find((f) => f.type === 'select') ?? fields[0];
		if (field) onEdit({ add: { field: field.key, op: first(field.type), value: defaultValue(field.type) } });
	}

	function setField(index: number, key: string) {
		const type = fields.find((f) => f.key === key)?.type ?? 'text';
		onEdit({ index, change: { field: key, op: first(type), value: defaultValue(type) } });
	}

	function setOperator({ index, value }: SavedFilter, type: FieldType, op: Operator) {
		const keep = needsValue(op) && !(op === 'contains' && Array.isArray(value));
		onEdit({ index, change: { op, value: keep ? value : undefined } });
	}

	function setText(index: number, type: FieldType, text: string) {
		const number = type === 'number' && text.trim() !== '' ? Number(text) : NaN;
		onEdit({ index, change: { value: Number.isNaN(number) ? text.trim() || undefined : number } });
	}

	function toggle({ index, value }: SavedFilter, name: string) {
		const chosen = toList(value).map(toText);
		const next = chosen.includes(name) ? chosen.filter((v) => v !== name) : [...chosen, name];
		onEdit({ index, change: { value: next.length ? next : undefined } });
	}
</script>

<div class="dp-filters" class:is-narrow={narrow}>
	{#each filters as filter (filter.index)}
		{@const field = fields.find((f) => f.key === filter.field)}
		{@const type = field?.type ?? 'text'}
		<div class="dp-filter">
			<select class="dropdown" aria-label="Field" value={filter.field} onchange={(e) => setField(filter.index, e.currentTarget.value)}>
				{#if !field}<option value={filter.field}>{filter.field} (missing)</option>{/if}
				{#each fields as f (f.key)}<option value={f.key}>{f.label}</option>{/each}
			</select>
			<select class="dropdown" aria-label="Condition" value={filter.op}
				onchange={(e) => setOperator(filter, type, e.currentTarget.value as Operator)}>
				{#each new Set([...operatorsOf(type), filter.op]) as op (op)}<option value={op}>{wordFor(op, type)}</option>{/each}
			</select>

			{#if !field || !needsValue(filter.op)}
				<!-- Nothing to fill in. -->
			{:else if type === 'checkbox'}
				<select class="dropdown" aria-label="Value" value={String(filter.value === true || filter.value === 'true')}
					onchange={(e) => onEdit({ index: filter.index, change: { value: e.currentTarget.value === 'true' } })}>
					<option value="true">Ticked</option>
					<option value="false">Not ticked</option>
				</select>
			{:else if hasOptions(field) && filter.op !== 'contains'}
				{@const chosen = toList(filter.value).map((v) => toText(v).toLowerCase())}
				<div class="dp-filter-options" role="group" aria-label="Values">
					{#each optionsOf(field, rows) as option (option.name)}
						{@const on = chosen.includes(option.name.toLowerCase())}
						<button type="button" class:is-on={on} aria-pressed={on} onclick={() => toggle(filter, option.name)}>
							{#if type === 'select'}<span class="dp-filter-dot" style:background={cssColor(option.color)}></span>{/if}
							{option.name}
						</button>
					{/each}
				</div>
			{:else}
				<input type={type === 'date' ? 'date' : type === 'number' ? 'number' : 'text'} step="any" aria-label="Value"
					value={isEmpty(filter.value) ? '' : toText(filter.value)}
					onchange={(e) => setText(filter.index, type, e.currentTarget.value)} />
			{/if}
			<button type="button" class="clickable-icon dp-filter-remove" aria-label="Remove filter"
				onclick={() => onEdit({ remove: filter.index })}>×</button>
		</div>
	{/each}
	<button type="button" class="dp-filter-add" onclick={add}>+ Add filter</button>
</div>

<style>
	.dp-filters {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--size-4-2);
		font-size: var(--font-ui-small);
	}
	.dp-filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-2);
	}
	.is-narrow .dp-filter {
		padding-bottom: var(--size-4-2);
		border-bottom: 1px solid var(--background-modifier-border);
	}
	.is-narrow .dp-filter > :is(select, input) { width: 100%; }
	.dp-filter-options { display: flex; flex-wrap: wrap; gap: 4px; }
	.dp-filter-options button {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 24px;
		padding: 0 8px;
		border: 1px solid var(--background-modifier-border);
		border-radius: 12px;
		background: transparent;
		box-shadow: none;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}
	.dp-filter-options button.is-on {
		border-color: var(--interactive-accent);
		background: color-mix(in srgb, var(--interactive-accent) 20%, transparent);
		color: var(--text-normal);
	}
	.dp-filter-dot { width: 8px; height: 8px; border-radius: 50%; }
	.dp-filter-remove { padding: 0 6px; font-size: var(--font-ui-medium); }
	.dp-filter-add {
		height: 26px;
		padding: 0 8px;
		background: transparent;
		box-shadow: none;
		color: var(--text-muted);
	}
	.dp-filter-add:hover { background: var(--background-modifier-hover); color: var(--text-normal); }
</style>

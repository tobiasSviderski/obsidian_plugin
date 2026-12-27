import { isEmpty, linkLabel, toDate, toNumber, toText } from '../../shared/data/query';
import type { FieldType } from '../../shared/data/query';
import { formatDate, parseDate, showNumber } from '../../shared/values';

/** How property values are shown in a cell, and how typed text becomes a value again. */

/** A piece of text, or a link in it. */
export interface Piece {
	text: string;
	/** Name of a note to open. */
	note?: string;
	/** Web address to open. */
	url?: string;
}

const LINK = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>]+/g;

/** Finds the links in a text. */
export function piecesOf(text: string): Piece[] {
	const pieces: Piece[] = [];
	let end = 0;
	for (const match of text.matchAll(LINK)) {
		if (match.index > end) pieces.push({ text: text.slice(end, match.index) });
		const [all, note, label, address] = match;
		if (note) pieces.push({ text: linkLabel(all) ?? note, note });
		else pieces.push({ text: label ?? all.replace(/^https?:\/\/(www\.)?|\/$/g, ''), url: address ?? all });
		end = match.index + all.length;
	}
	if (end < text.length) pieces.push({ text: text.slice(end) });
	return pieces;
}

/** One value of a property as text, before links are looked for. */
export function showValue(value: unknown, type: FieldType): string {
	if (type === 'number') {
		const number = toNumber(value);
		if (number !== null) return showNumber(number);
	}
	if (type === 'date') {
		const day = toDate(value);
		const time = typeof value === 'string' ? /[T ](\d{2}:\d{2})/.exec(value)?.[1] : undefined;
		if (day) return [formatDate(day), time].filter(Boolean).join(', ');
	}
	return typeof value === 'string' ? value : toText(value);
}

/** True for values such as nested YAML, which a cell cannot edit without breaking them. */
export function isFixed(value: unknown): boolean {
	const items: unknown[] = Array.isArray(value) ? value : [value];
	return items.some((item) => typeof item === 'object' && item !== null);
}

/** A list is edited with commas between, or with lines when an item has a comma itself. */
const separatorOf = (value: unknown) =>
	(Array.isArray(value) && value.some((item) => String(item).includes(',')) ? '\n' : ', ');

export function editText(value: unknown): string {
	if (isEmpty(value)) return '';
	return Array.isArray(value) ? value.map(String).join(separatorOf(value)) : String(value);
}

function readItem(text: string, type: FieldType, before: unknown): unknown {
	const item = text.trim();
	if (!item) return null;
	if (type === 'number' || typeof before === 'number') return toNumber(item) ?? item;
	if (type === 'date') return parseDate(item) ?? item;
	return item;
}

/** The value for typed text. A property that was a list stays a list. */
export function readValue(text: string, type: FieldType, before: unknown): unknown {
	if (!Array.isArray(before)) return readItem(text, type, before);
	const items = text.split(separatorOf(before) === '\n' ? '\n' : /,(?![^[]*\]\])/);
	return items.map((item) => readItem(item, type, before[0])).filter((item) => item !== null);
}

/** Adds an item to a value, or takes it out. Lists stay lists. */
export function toggleItem(value: unknown, item: string, asList: boolean): unknown {
	const items: unknown[] = Array.isArray(value) ? value : isEmpty(value) ? [] : [value];
	const has = items.some((v) => toText(v) === toText(item));
	if (!asList) return has ? null : item;
	return has ? items.filter((v) => toText(v) !== toText(item)) : [...items, item];
}

import type { App, Editor, TFile } from 'obsidian';

export interface SlashContext {
	app: App;
	editor: Editor;
	file: TFile;
}

/** One line of the slash menu. */
export interface SlashItem {
	group: string;
	name: string;
	description?: string;
	icon: string;
	/** Other words that find this item. */
	keywords?: string;
	/** Runs after the typed `/text` is removed, with the cursor where it was. */
	run: (context: SlashContext) => void | Promise<void>;
}

export const FEATURE_GROUP = 'Dynamic pages';

/** How well an item fits the typed text: 0 is best, null is no match. */
function score(item: SlashItem, query: string): number | null {
	const name = item.name.toLowerCase();
	if (name.startsWith(query)) return 0;
	if (name.split(/\s+/).some((word) => word.startsWith(query))) return 1;
	if (item.keywords?.split(' ').some((word) => word.startsWith(query))) return 2;
	return query.length > 1 && name.includes(query) ? 3 : null;
}

/** Best matches first, but items of a group stay together. */
export function filterItems(items: SlashItem[], text: string): SlashItem[] {
	const query = text.trim().toLowerCase();
	if (!query) return items;

	const groups = new Map<string, { item: SlashItem; score: number }[]>();
	for (const item of items) {
		const value = score(item, query);
		if (value === null) continue;
		const group = groups.get(item.group) ?? [];
		group.push({ item, score: value });
		groups.set(item.group, group);
	}
	return [...groups.values()]
		.map((group) => group.sort((a, b) => a.score - b.score))
		.sort((a, b) => (a[0]?.score ?? 0) - (b[0]?.score ?? 0))
		.flatMap((group) => group.map(({ item }) => item));
}

import { Text } from '@codemirror/state';
import { Notice, TFile } from 'obsidian';
import type { App, MarkdownPostProcessorContext } from 'obsidian';
import { blockText, findBlocks } from './editor/find-blocks';
import type { Block } from './editor/find-blocks';

/** Finds the block of a Reading view section. `first` allows sections that start a few lines into it. */
export function blockOfSection(
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext,
	kind: string,
	linesInto = 0,
): { block: Block; rest: string } | null {
	const section = ctx.getSectionInfo(el);
	if (!section) return null;
	const lines = section.text.split(/\r?\n/);
	const doc = Text.of(lines);
	const block = findBlocks(doc, new Set([kind])).find((b) => {
		const start = doc.lineAt(b.from).number - 1; // counted from 0, like the section
		return section.lineStart >= start && section.lineStart <= start + linesInto;
	});
	if (!block) return null;
	// Text right under a block belongs to it in Markdown, but not for us.
	const rest = lines.slice(doc.lineAt(block.to).number, section.lineEnd + 1).join('\n').trim();
	return { block, rest };
}

/** Saves a change made in Reading view, where there is no editor. */
export async function saveBlock(app: App, path: string, block: Pick<Block, 'kind' | 'source' | 'from'>, next: string): Promise<void> {
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) return;

	let saved = false;
	await app.vault.process(file, (data) => {
		const eol = data.includes('\r\n') ? '\r\n' : '\n';
		const text = data.replace(/\r\n/g, '\n');
		// The same block may be in the note twice: take the one nearest to where it was.
		const [match] = findBlocks(Text.of(text.split('\n')), new Set([block.kind]))
			.filter((b) => b.source === block.source)
			.sort((a, b) => Math.abs(a.from - block.from) - Math.abs(b.from - block.from));
		if (!match) return data;
		saved = true;
		return (text.slice(0, match.from) + blockText(match, next) + text.slice(match.to)).replace(/\n/g, eol);
	});
	if (!saved) new Notice('This part of the note has changed. Try again.');
}

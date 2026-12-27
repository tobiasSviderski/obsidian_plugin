import { SuggestModal, TFile, getIconIds, setIcon } from 'obsidian';
import type { App } from 'obsidian';

const IMAGES = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg', 'bmp']);

/** Every typed word must be in the name, in any order. */
function matches(name: string, query: string): boolean {
	const text = name.toLowerCase();
	return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

/** Picks a picture of the vault, or a web link. */
export class CoverModal extends SuggestModal<TFile | string> {
	constructor(app: App, private onPick: (cover: string) => void) {
		super(app);
		this.setPlaceholder('Pick an image or paste a web link');
		this.emptyStateText = 'No images found. Add one to your vault or paste a web link.';
		this.limit = 50;
	}

	getSuggestions(query: string): (TFile | string)[] {
		const text = query.trim();
		if (/^https?:\/\/\S+$/i.test(text)) return [text];
		return this.app.vault
			.getFiles()
			.filter((file) => IMAGES.has(file.extension.toLowerCase()) && matches(file.path, text))
			.sort((a, b) => Number(isCover(b)) - Number(isCover(a)) || a.path.localeCompare(b.path));
	}

	renderSuggestion(item: TFile | string, el: HTMLElement): void {
		el.addClass('dp-cover-choice');
		if (item instanceof TFile) {
			el.createEl('img', { attr: { src: this.app.vault.getResourcePath(item), alt: '', loading: 'lazy' } });
			el.createDiv({ text: item.basename });
		} else {
			el.createDiv({ text: `Use ${item}` });
		}
	}

	onChooseSuggestion(item: TFile | string): void {
		// A link, because Obsidian updates it when the picture is moved or renamed.
		const link = (file: TFile) => `[[${this.app.metadataCache.fileToLinktext(file, '')}]]`;
		this.onPick(item instanceof TFile ? link(item) : item);
	}
}

const isCover = (file: TFile) => /(^|\/)covers?\//i.test(file.path);

/** Picks one of Obsidian's icons, or an emoji. */
export class IconModal extends SuggestModal<string> {
	constructor(app: App, private onPick: (icon: string) => void) {
		super(app);
		this.setPlaceholder('Search icons or type an emoji');
		this.limit = 100;
	}

	getSuggestions(query: string): string[] {
		const text = query.trim();
		if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text)) return [text];
		return getIconIds()
			.filter((id) => id.startsWith('lucide-'))
			.map((id) => id.slice('lucide-'.length))
			.filter((id) => matches(id, text))
			.sort((a, b) => Number(b.startsWith(text)) - Number(a.startsWith(text)) || a.localeCompare(b));
	}

	renderSuggestion(icon: string, el: HTMLElement): void {
		el.addClass('dp-icon-choice');
		drawIcon(el.createSpan(), icon);
		if (el.querySelector('svg')) el.createSpan({ text: icon });
	}

	onChooseSuggestion(icon: string): void {
		this.onPick(icon);
	}
}

/** Draws an icon by name. Anything that is not a name, such as an emoji, shows as text. */
export function drawIcon(el: HTMLElement, icon: string): void {
	el.empty();
	if (/^[a-z0-9-]+$/.test(icon)) setIcon(el, icon);
	if (!el.querySelector('svg')) el.setText(icon);
}

import { FuzzySuggestModal, Modal, Setting, prepareFuzzySearch } from 'obsidian';
import type { App, FuzzyMatch, TFile } from 'obsidian';
import { COLORS, colorAt, cssColor } from '../../shared/colors';
import type { Color } from '../../shared/colors';
import { FIELD_TYPES, linkLabel } from '../../shared/data/query';
import type { FieldType } from '../../shared/data/query';
import type { Option } from '../../shared/data/settings';

export const TYPE_NAMES: Record<FieldType, string> = {
	text: 'Text', number: 'Number', date: 'Date', checkbox: 'Checkbox', select: 'Select', link: 'Link to a note',
};

/** A small form with one button. Enter saves it. */
abstract class FormModal extends Modal {
	protected abstract save(): boolean | void;

	protected addSave(text: string): void {
		new Setting(this.contentEl).addButton((button) =>
			button.setButtonText(text).setCta().onClick(() => this.submit()));
		this.scope.register([], 'Enter', (e) => {
			if (e.isComposing) return;
			this.submit();
			return false;
		});
	}

	private submit(): void {
		if (this.save() !== false) this.close();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Asks for one line of text. */
export class TextModal extends FormModal {
	constructor(app: App, private heading: string, private value: string, private button: string, private onSave: (text: string) => void) {
		super(app);
	}

	onOpen(): void {
		this.setTitle(this.heading);
		new Setting(this.contentEl).setName('Name').addText((input) => {
			input.setValue(this.value).onChange((text) => (this.value = text));
			window.setTimeout(() => input.inputEl.select());
		});
		this.addSave(this.button);
	}

	protected save(): boolean {
		if (!this.value.trim()) return false;
		this.onSave(this.value.trim());
		return true;
	}
}

/** Asks for the name and type of a new field. */
export class FieldModal extends FormModal {
	private name = '';
	private type: FieldType = 'text';

	constructor(app: App, private taken: string[], private onSave: (key: string, type: FieldType) => void) {
		super(app);
	}

	onOpen(): void {
		this.setTitle('New field');
		new Setting(this.contentEl)
			.setName('Name')
			.setDesc('The name of the property in the notes.')
			.addText((input) => input.onChange((text) => (this.name = text.trim())));
		new Setting(this.contentEl).setName('Type').addDropdown((dropdown) => {
			for (const type of FIELD_TYPES) dropdown.addOption(type, TYPE_NAMES[type]);
			dropdown.onChange((type) => (this.type = type as FieldType));
		});
		this.addSave('Add field');
	}

	protected save(): boolean {
		if (!this.name) return false;
		if (this.taken.includes(this.name)) {
			this.setTitle(`There is already a field "${this.name}"`);
			return false;
		}
		this.onSave(this.name, this.type);
		return true;
	}
}

export interface EditedOption extends Option {
	/** The name before the change. Undefined for a new option. */
	was?: string;
}

/** Names, colours and order of the options of a select field. */
export class OptionsModal extends Modal {
	private options: EditedOption[];

	constructor(app: App, private label: string, options: Option[], private onSave: (options: EditedOption[]) => void) {
		super(app);
		this.options = options.map((o) => ({ ...o, was: o.name }));
	}

	onOpen(): void {
		this.setTitle(`Options of ${this.label}`);
		this.draw();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private draw(focus?: number): void {
		const { contentEl, options } = this;
		contentEl.empty();
		contentEl.createEl('p', {
			cls: 'setting-item-description',
			text: 'A new name is also written to the notes that use the option.',
		});

		options.forEach((option, i) => {
			const row = new Setting(contentEl).setClass('dp-option');
			const dot = row.nameEl.createSpan({ cls: 'dp-option-dot' });
			const paint = () => dot.setCssProps({ '--dp-option': cssColor(option.color) });
			paint();
			row.addText((input) => {
				input.setValue(option.name).onChange((name) => (option.name = name));
				input.inputEl.setAttribute('aria-label', 'Name');
				if (i === focus) window.setTimeout(() => input.inputEl.select());
			});
			row.addDropdown((dropdown) => {
				for (const color of COLORS) dropdown.addOption(color, color.charAt(0).toUpperCase() + color.slice(1));
				dropdown.setValue(option.color).onChange((color) => {
					option.color = color as Color;
					paint();
				});
				dropdown.selectEl.setAttribute('aria-label', 'Colour');
			});
			row.addExtraButton((button) => button.setIcon('arrow-up').setTooltip('Move up').setDisabled(i === 0).onClick(() => {
				options.splice(i - 1, 0, ...options.splice(i, 1));
				this.draw();
			}));
			row.addExtraButton((button) => button.setIcon('trash-2').setTooltip('Remove').onClick(() => {
				options.splice(i, 1);
				this.draw();
			}));
		});

		new Setting(contentEl)
			.addButton((button) => button.setButtonText('Add option').onClick(() => {
				options.push({ name: 'New option', color: colorAt(options.length) });
				this.draw(options.length - 1);
			}))
			.addButton((button) => button.setButtonText('Save').setCta().onClick(() => {
				const names = new Set<string>();
				const valid = options
					.map((o) => ({ ...o, name: o.name.trim() }))
					.filter((o) => o.name && !names.has(o.name) && names.add(o.name));
				this.close();
				this.onSave(valid);
			}));
	}
}

interface LinkChoice {
	link: string; // `[[Note]]`
	name: string;
	path?: string;
	chosen: boolean;
}

/** Picks a note for a link field. Picking a chosen one takes it out. */
export class LinkModal extends FuzzySuggestModal<LinkChoice> {
	private choices: LinkChoice[];

	constructor(
		app: App,
		sourcePath: string,
		chosen: string[],
		/** Links that other rows have in this field. They come first. */
		used: string[],
		private query: string,
		private onPick: (link: string) => void,
		private onDone: () => void,
	) {
		super(app);
		this.setPlaceholder('Note to link to');
		const names = new Set(chosen.map((link) => linkLabel(link) ?? link));
		const seen = new Set<string>();
		const choice = (link: string, path?: string): LinkChoice[] => {
			const name = linkLabel(link) ?? link;
			if (seen.has(name)) return [];
			seen.add(name);
			return [{ link, name, path, chosen: names.has(name) }];
		};
		const linkTo = (file: TFile) => `[[${app.metadataCache.fileToLinktext(file, sourcePath)}]]`;
		this.choices = [
			...[...chosen, ...used].flatMap((link) => choice(link)),
			...app.vault.getMarkdownFiles().sort((a, b) => b.stat.mtime - a.stat.mtime).flatMap((f) => choice(linkTo(f), f.path)),
		];
	}

	onOpen(): void {
		void super.onOpen();
		if (!this.query) return;
		this.inputEl.value = this.query;
		this.inputEl.dispatchEvent(new Event('input'));
	}

	onClose(): void {
		super.onClose();
		window.setTimeout(this.onDone);
	}

	getItems(): LinkChoice[] {
		return this.choices;
	}

	getItemText(choice: LinkChoice): string {
		return choice.name;
	}

	getSuggestions(query: string): FuzzyMatch<LinkChoice>[] {
		const matches = super.getSuggestions(query);
		const name = query.trim().replace(/[[\]|#^\\]/g, '');
		if (!name || this.choices.some((c) => c.name.toLowerCase() === name.toLowerCase())) return matches;
		const match = prepareFuzzySearch(name)(name) ?? { score: 0, matches: [] };
		return [...matches, { item: { link: `[[${name}]]`, name: `Link to "${name}", a note that is not there yet`, chosen: false }, match: { ...match, matches: [] } }];
	}

	renderSuggestion(match: FuzzyMatch<LinkChoice>, el: HTMLElement): void {
		const { chosen, path } = match.item;
		if (chosen) el.createSpan({ text: '✓ ' });
		super.renderSuggestion(match, el.createSpan());
		if (chosen) el.createEl('small', { cls: 'dp-choice-note', text: 'Pick again to remove' });
		else if (path?.includes('/')) el.createEl('small', { cls: 'dp-choice-note', text: path.slice(0, path.lastIndexOf('/')) });
	}

	onChooseItem(choice: LinkChoice): void {
		this.onPick(choice.link);
	}
}

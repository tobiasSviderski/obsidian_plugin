import { Feature } from '../feature';
import { MARKDOWN_ITEMS } from './markdown-items';
import type { SlashItem } from './items';
import { SlashMenu } from './slash-menu';
import { templateItems } from './templates';

export class SlashFeature extends Feature {
	readonly id = 'slash';
	readonly name = 'Slash menu';
	readonly description = 'Type / to insert any of the above, or your templates.';

	register(): void {
		const { plugin } = this;
		plugin.registerEditorSuggest(new SlashMenu(plugin.app, () => this.enabled, () => this.loadItems()));
	}

	private async loadItems(): Promise<SlashItem[]> {
		const { app, features, settings } = this.plugin;
		return [
			...features.filter((f) => f.enabled).flatMap((f) => f.slashItems()),
			...MARKDOWN_ITEMS,
			...(await templateItems(app, settings.templateFolder)),
		];
	}
}

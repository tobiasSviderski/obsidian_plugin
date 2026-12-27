import { Component } from 'obsidian';
import type DynamicPagesPlugin from '../main';
import type { FeatureId } from '../settings';
import { ReadingBlock } from '../shared/reading-block';
import type { BlockRender } from '../shared/svelte-block';
import type { SlashItem } from './slash/items';

export abstract class Feature extends Component {
	abstract readonly id: FeatureId;
	abstract readonly name: string;
	abstract readonly description: string;

	constructor(protected plugin: DynamicPagesPlugin) {
		super();
	}

	get enabled(): boolean {
		return this.plugin.settings.features[this.id];
	}

	/** Runs once when the plugin loads. Register code blocks here. */
	abstract register(): void;

	/** What this feature adds to the slash menu. */
	slashItems(): SlashItem[] {
		return [];
	}

	/** A block that renders in Reading view and Live Preview while this feature is on. */
	protected registerBlock(language: string, render: BlockRender): void {
		this.plugin.blockRenderers.set(language, { feature: this, render });

		this.plugin.registerMarkdownCodeBlockProcessor(language, (source, el, ctx) => {
			if (!this.enabled) {
				el.createEl('pre').createEl('code', { text: source });
				return;
			}
			ctx.addChild(new ReadingBlock(this.plugin.app, language, source, el, ctx, render));
		});
	}
}

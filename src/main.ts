import { MarkdownView, Plugin } from 'obsidian';
import { DEFAULT_SETTINGS, DynamicPagesSettingTab } from './settings';
import type { DynamicPagesSettings, FeatureId } from './settings';
import { Feature } from './features/feature';
import { DbFeature } from './features/db';
import { TableFeature } from './features/table';
import { ChartFeature } from './features/chart';
import { LayoutFeature } from './features/layout';
import { SlashFeature } from './features/slash';
import type { Extension } from '@codemirror/state';
import type { BlockRender } from './shared/svelte-block';
import { solidBlocks } from './shared/editor/solid-blocks';

export default class DynamicPagesPlugin extends Plugin {
	settings!: DynamicPagesSettings;
	features: Feature[] = [];
	blockRenderers = new Map<string, { feature: Feature; render: BlockRender}>();
	private editorExtensions: Extension[] = [];

	async onload() {
		await this.loadSettings();

		this.features = [
			new DbFeature(this),
			new TableFeature(this),
			new ChartFeature(this),
			new LayoutFeature(this),
			new SlashFeature(this),
		];

		for (const feature of this.features) {
			feature.register();
			if (feature.enabled) this.addChild(feature);
		}

		this.editorExtensions.push(solidBlocks(this));
		this.registerEditorExtension(this.editorExtensions);

		this.addSettingTab(new DynamicPagesSettingTab(this.app, this));
	}

	async setFeatureEnabled(id: FeatureId, on: boolean) {
		const feature = this.features.find((f) => f.id === id);
		if (!feature) return;

		this.settings.features[id] = on;
		await this.saveSettings();

		if (on) this.addChild(feature);
		else this.removeChild(feature);

		this.rerenderOpenNotes();
		this.editorExtensions.length = 0;
		this.editorExtensions.push(solidBlocks(this));
		this.app.workspace.updateOptions();
	}

	/** The kinds of blocks to draw, without those of features that are off. */
	enabledKinds(): Set<string> {
		return new Set([...this.blockRenderers].filter(([, e]) => e.feature.enabled).map(([kind]) => kind));
	}

	/** Redraws Reading view, in one note or in all open ones. */
	rerenderOpenNotes(path?: string) {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			if (leaf.view instanceof MarkdownView && (!path || leaf.view.file?.path === path)) {
				leaf.view.previewMode.rerender(true);
			}
		}
	}

	async loadSettings() {
		const saved = ((await this.loadData()) ?? {}) as Partial<DynamicPagesSettings>;
		this.settings = {
			...DEFAULT_SETTINGS,
			...saved,
			features: { ...DEFAULT_SETTINGS.features, ...saved.features },
		};
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

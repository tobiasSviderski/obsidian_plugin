import { App, PluginSettingTab, Setting } from 'obsidian';
import type DynamicPagesPlugin from './main';

export type FeatureId = 'db' | 'table' | 'chart' | 'layout' | 'slash';

export interface DynamicPagesSettings {
	features: Record<FeatureId, boolean>;
	/** Folder for the slash menu. Empty: the one of Obsidian's Templates plugin. */
	templateFolder: string;
}

export const DEFAULT_SETTINGS: DynamicPagesSettings = {
	features: {
		db: true,
		table: true,
		chart: true,
		layout: true,
		slash: true
	},
	templateFolder: '',
};

export class DynamicPagesSettingTab extends PluginSettingTab {
	plugin: DynamicPagesPlugin;

	constructor(app: App, plugin: DynamicPagesPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty()

		new Setting(containerEl).setName('Features').setHeading();

		for (const feature of this.plugin.features) {
			new Setting(containerEl)
				.setName(feature.name)
				.setDesc(feature.description)
				.addToggle((toggle) =>
					toggle.setValue(feature.enabled).onChange(async (on) => {
						await this.plugin.setFeatureEnabled(feature.id, on);
					}),
				);
		}

		new Setting(containerEl).setName('Slash menu').setHeading();

		new Setting(containerEl)
			.setName('Template folder')
			.setDesc('Notes in this folder show in the slash menu. Leave empty to use the folder of the core templates plugin.')
			.addText((text) =>
				text
					.setPlaceholder('Example: Templates')
					.setValue(this.plugin.settings.templateFolder)
					.onChange(async (folder) => {
						this.plugin.settings.templateFolder = folder.trim();
						await this.plugin.saveSettings();
					}),
			);
	}
}



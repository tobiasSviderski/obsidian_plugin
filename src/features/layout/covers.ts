import { Component, MarkdownView, TFile, debounce } from 'obsidian';
import type { App } from 'obsidian';
import { writable } from 'svelte/store';
import type { Writable } from 'svelte/store';
import { mountSvelte } from '../../shared/svelte-block';
import type { Cleanup } from '../../shared/svelte-block';
import Cover from './components/Cover.svelte';
import { CoverModal, IconModal } from './cover-modals';

export interface CoverData {
	/** Address of the picture, or null without one. */
	image: string | null;
	/** Which part of the picture shows: 0 is the top, 100 the bottom. */
	position: number;
	icon: string | null;
}

interface Header {
	el: HTMLElement;
	data: Writable<CoverData>;
	path: string;
	remove: Cleanup;
}

function readText(value: unknown): string {
	// Obsidian reads an unquoted [[link]] as a list in a list.
	const first: unknown = Array.isArray(value) ? value.flat(2)[0] : value;
	return typeof first === 'string' ? first.trim() : '';
}

/** Turns `[[picture.jpg]]`, `Covers/picture.jpg` or a web address into something an image can show. */
function resolveImage(app: App, value: unknown, sourcePath: string): string | null {
	const text = readText(value);
	if (!text) return null;
	if (/^https?:\/\//i.test(text)) return text;
	const link = text.replace(/^!?\[\[/, '').replace(/\]\]$/, '').split('|')[0] ?? '';
	const file = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
	return file ? app.vault.getResourcePath(file) : null;
}

function readCover(app: App, file: TFile): CoverData {
	const properties: Record<string, unknown> = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	const position = Number(properties['cover-position'] ?? 50);
	return {
		image: resolveImage(app, properties.cover, file.path),
		position: Number.isFinite(position) ? Math.min(100, Math.max(0, position)) : 50,
		icon: readText(properties.icon) || null,
	};
}

/** Shows the `cover` and `icon` properties above the title of open notes. */
export class Covers extends Component {
	private headers = new Map<HTMLElement, Header>();

	/** For Reading view, which adds its title a moment after it opens. */
	readonly refreshSoon = debounce(() => this.refresh(), 0, true);

	constructor(private app: App) {
		super();
	}

	onload(): void {
		const refresh = () => this.refresh();
		this.registerEvent(this.app.workspace.on('layout-change', () => {
			this.refresh();
			this.refreshSoon();
		}));
		this.registerEvent(this.app.workspace.on('file-open', refresh));
		this.registerEvent(this.app.metadataCache.on('changed', refresh));
		// Pictures can be found only after all files are read.
		this.registerEvent(this.app.metadataCache.on('resolved', refresh));
		this.registerEvent(this.app.vault.on('rename', refresh));
		this.app.workspace.onLayoutReady(refresh);
	}

	onunload(): void {
		this.refreshSoon.cancel();
		for (const header of this.headers.values()) this.drop(header);
		this.headers.clear();
	}

	has(file: TFile, property: 'cover' | 'icon'): boolean {
		return readText(this.app.metadataCache.getFileCache(file)?.frontmatter?.[property]) !== '';
	}

	pickCover(file: TFile): void {
		new CoverModal(this.app, (cover) => void this.save(file, { cover, 'cover-position': undefined })).open();
	}

	pickIcon(file: TFile): void {
		new IconModal(this.app, (icon) => void this.save(file, { icon })).open();
	}

	removeCover(file: TFile): void {
		void this.save(file, { cover: undefined, 'cover-position': undefined });
	}

	removeIcon(file: TFile): void {
		void this.save(file, { icon: undefined });
	}

	private async save(file: TFile, changes: Record<string, string | number | undefined>): Promise<void> {
		// What was just typed must be in the file before the properties change.
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view?.file === file) await view.save();
		await this.app.fileManager.processFrontMatter(file, (properties: Record<string, unknown>) => {
			for (const [key, value] of Object.entries(changes)) {
				if (value === undefined) delete properties[key];
				else properties[key] = value;
			}
		});
	}

	private refresh(): void {
		const used = new Set<HTMLElement>();
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const { view } = leaf;
			if (!(view instanceof MarkdownView) || !view.file) continue;
			const data = readCover(this.app, view.file);
			if (!data.image && !data.icon) continue;

			// Live Preview and Reading view each have their own title.
			for (const selector of ['.cm-sizer', '.markdown-preview-view .mod-header']) {
				const host = view.contentEl.querySelector<HTMLElement>(selector);
				if (!host) continue;
				used.add(host);
				this.show(host, view.file, data);
			}
		}
		for (const [host, header] of this.headers) {
			if (used.has(host)) continue;
			this.drop(header);
			this.headers.delete(host);
		}
	}

	private show(host: HTMLElement, file: TFile, data: CoverData): void {
		const current = this.headers.get(host);
		if (current?.path === file.path) {
			current.data.set(data);
			if (host.firstChild !== current.el) host.prepend(current.el);
			return;
		}
		if (current) this.drop(current);

		const el = createDiv({ cls: 'dp-cover-box' });
		host.prepend(el);
		const store = writable(data);
		// Obsidian redraws the title now and then, which takes our element out.
		const observer = new MutationObserver(() => {
			if (host.firstChild !== el) host.prepend(el);
		});
		observer.observe(host, { childList: true });
		const unmount = mountSvelte(el, Cover, {
			data: store,
			onPickCover: () => this.pickCover(file),
			onPickIcon: () => this.pickIcon(file),
			onMove: (position: number) => void this.save(file, { 'cover-position': position }),
		});
		const remove = () => {
			observer.disconnect();
			unmount();
		};
		this.headers.set(host, { el, data: store, path: file.path, remove });
	}

	private drop(header: Header): void {
		header.remove();
		header.el.remove();
	}
}

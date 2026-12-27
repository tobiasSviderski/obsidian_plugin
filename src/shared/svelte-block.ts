import { MarkdownRenderChild } from 'obsidian';
import { mount, unmount } from 'svelte';
import type { Component } from 'svelte';

export type Cleanup = () => void;

export interface BlockContext {
	sourcePath: string;
	/** Reading view: the block is not for editing, apart from checkboxes. */
	readonly?: boolean;
	/** Set only in Live Preview: move the cursor out of the widget. */
	onLeave?: (direction: 'up' | 'down') => void;
	/** Replace the block's text in the note. */
	onChange?: (source: string) => void;
	/** Set only in Live Preview: show the raw text until the cursor leaves it. */
	onEditSource?: () => void;
	onUndo?: () => void;
	onRedo?: () => void;
	/** The Markdown table right above the block. */
	tableAbove?: () => string | null | Promise<string | null>;
}

export interface BlockHandle {
	destroy: Cleanup;
	/** Shows new text in the same element. Without it, the block is drawn again. */
	update?: (source: string) => void;
	/** Called when other text of the note changed. */
	noteChanged?: () => void;
}

export type BlockRender = (source: string, el: HTMLElement, ctx: BlockContext) => Cleanup | BlockHandle | void;

/** Mounts a Svelte component and returns the function that removes it. */

export function mountSvelte<Props extends Record<string, unknown>>(
	el: HTMLElement,
	component: Component<Props>,
	props: Props,	
): Cleanup {
	const instance = mount(component, { target: el, props });
	return () => void unmount(instance);
}

/** Reading view: run a render function while the block is on screen. */
export class BlockChild extends MarkdownRenderChild {
	private cleanup: Cleanup | undefined;

	/**
	 *
	 */
	constructor(el: HTMLElement, private start: () => ReturnType<BlockRender>) {
		super(el);
	}

	onload() {
		const result = this.start();
		this.cleanup = typeof result === 'object' ? result.destroy : (result ?? undefined);
	}

	onunload(): void {
		this.cleanup?.();
	}

}

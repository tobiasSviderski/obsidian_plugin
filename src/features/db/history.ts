export interface ValueChange {
	path: string;
	key: string;
	before: unknown; // undefined: the note did not have the property
	after: unknown;
}

/** Something done in a database. The editor's own undo only knows the open note. */
export interface Step {
	values?: ValueChange[];
	settings?: { before: string; after: string };
	rename?: { from: string; to: string };
	created?: { path: string; content: string };
}

const LIMIT = 100;

export class History {
	private done: Step[] = [];
	private undone: Step[] = [];

	add(step: Step): void {
		this.done.push(step);
		if (this.done.length > LIMIT) this.done.shift();
		this.undone = [];
	}

	takeUndo(): Step | undefined {
		const step = this.done.pop();
		if (step) this.undone.push(step);
		return step;
	}

	takeRedo(): Step | undefined {
		const step = this.undone.pop();
		if (step) this.done.push(step);
		return step;
	}
}

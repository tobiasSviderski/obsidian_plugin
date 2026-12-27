/** The colours of options and charts, in the order they are given out. The values are in styles.css. */
export const COLORS = ['blue', 'orange', 'teal', 'yellow', 'pink', 'green', 'purple', 'red', 'gray'] as const;
export type Color = (typeof COLORS)[number];

export function readColor(value: unknown): Color | undefined {
	return COLORS.find((color) => color === value);
}

export function colorAt(index: number): Color {
	return COLORS[index % COLORS.length] ?? 'gray';
}

export const cssColor = (color: Color) => `var(--dp-${color})`;

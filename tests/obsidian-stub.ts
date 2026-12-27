import { parse, stringify } from 'yaml';

/** The parts of Obsidian that the tested modules use. */
export const parseYaml = (text: string): unknown => parse(text);
export const stringifyYaml = (value: unknown): string => stringify(value);

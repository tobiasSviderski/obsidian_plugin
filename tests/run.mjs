// Bundles the tests and runs them with Node's own test runner.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import esbuild from 'esbuild';

const out = mkdtempSync(join(tmpdir(), 'dp-tests-'));
await esbuild.build({
	entryPoints: readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => `tests/${f}`),
	bundle: true,
	platform: 'node',
	format: 'cjs',
	outdir: out,
	outExtension: { '.js': '.cjs' },
	alias: { obsidian: './tests/obsidian-stub.ts' },
});
const files = readdirSync(out).map((f) => join(out, f));
const { status } = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
rmSync(out, { recursive: true });
process.exit(status ?? 1);

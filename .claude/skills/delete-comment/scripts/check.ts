import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BASELINE_FILE } from '../../../../scripts/lint/baseline';
import { changedFiles, fail, isCode, mergeBase, plural, readAt } from './repo';
import { codeChange } from './same-code';

const { values, positionals: zones } = parseArgs({
  allowPositionals: true,
  options: { base: { type: 'string', default: 'origin/main' } },
});

const commit = mergeBase(values.base);
const problems: string[] = [];
let checked = 0;

for (const { status, file } of changedFiles(commit, zones)) {
  if (file.endsWith('.md') || file === BASELINE_FILE) continue;
  if (!isCode(file)) {
    problems.push(`${file} Una limpieza no toca este archivo.`);
  } else if (status !== 'M') {
    problems.push(`${file} Una limpieza no agrega ni borra archivos de código.`);
  } else {
    const change = await codeChange(file, readAt(commit, file), readFileSync(file, 'utf8'));
    if (change) problems.push(change);
    checked += 1;
  }
}

if (problems.length > 0) fail(...problems);
console.log(`Código idéntico sin comentarios en ${plural(checked, 'archivo tocado', 'archivos tocados')} frente a ${values.base}.`);

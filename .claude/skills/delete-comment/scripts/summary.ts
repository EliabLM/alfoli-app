import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BASELINE_FILE, parseBaseline, totalComments } from '../../../../scripts/lint/baseline';
import { CATEGORIES, readClassification } from './classification';
import { changedFiles, mergeBase, plural, readAt } from './repo';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { base: { type: 'string', default: 'origin/main' } },
});

const entries = readClassification(positionals[0]);
const commit = mergeBase(values.base);

const number = new Intl.NumberFormat('es-CO');
const unique = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
const lineCount = (code: string) => code.split('\n').length;
const names = (list: string[]) => list.map((path) => `\`${path}\``).join(', ');

const files = unique(entries.map(({ file }) => file));
const deletedLines = files.reduce(
  (total, file) => total + lineCount(readAt(commit, file)) - lineCount(readFileSync(file, 'utf8')),
  0,
);

const before = totalComments(parseBaseline(readAt(commit, BASELINE_FILE)));
const after = existsSync(BASELINE_FILE) ? totalComments(parseBaseline(readFileSync(BASELINE_FILE, 'utf8'))) : 0;

const targets = unique(entries.flatMap((entry) => [...entry.targets, entry.keptUntil]).filter(Boolean));
const issues = targets.filter((target) => target.startsWith('#'));
const documents = targets.filter((target) => !target.startsWith('#'));
const adrs = documents.filter((path) => path.startsWith('docs/adr/'));
const others = documents.filter((path) => !path.startsWith('docs/adr/'));
const changes = new Map(changedFiles(commit, []).map(({ file, status }) => [file, status]));
const kept = entries.filter(({ keptUntil }) => keptUntil);

const always = (label: string, list: string) => `- **${label}:** ${list || 'ninguno'}.`;
const ifAny = (label: string, list: string) => (list ? [always(label, list)] : []);

console.log(
  [
    '| Categoría | Comentarios |',
    '| --- | --- |',
    ...CATEGORIES.map((category) => `| ${category} | ${number.format(entries.filter((entry) => entry.category === category).length)} |`),
    `| **Total** | **${number.format(entries.length)}** |`,
    '',
    `- **Líneas borradas:** ${number.format(deletedLines)}, en ${plural(files.length, 'archivo', 'archivos')} de código.`,
    `- **Base del lint:** de ${number.format(before)} a ${number.format(after)}.`,
    always('Issues', issues.join(', ')),
    always('ADR creados', names(adrs.filter((path) => changes.get(path) === 'A'))),
    always('ADR ampliados', names(adrs.filter((path) => changes.get(path) === 'M'))),
    ...ifAny('Otros documentos', names(others)),
    ...ifAny('Ya estaba en', names(adrs.filter((path) => !changes.has(path)))),
    ...ifAny('Se quedan en la base', kept.map(({ id, keptUntil }) => `\`${id}\` (${keptUntil})`).join(', ')),
  ].join('\n'),
);

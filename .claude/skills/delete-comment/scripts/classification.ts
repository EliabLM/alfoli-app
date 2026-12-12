import { existsSync, readFileSync } from 'node:fs';
import { fail } from './repo';

export const CATEGORIES = ['Tautology', 'Stale', 'Excuse', 'Decision Record'];

export type Entry = { id: string; file: string; category: string; targets: string[]; keptUntil: string };

const ISSUE = /^#\d+$/;

function problemIn({ category, targets, keptUntil }: Entry) {
  if (!CATEGORIES.includes(category)) return `La categoría "${category}" no existe. Use ${CATEGORIES.join(', ')}.`;
  const unknown = targets.find((target) => !ISSUE.test(target) && !(target.endsWith('.md') && existsSync(target)));
  if (unknown) return `El destino "${unknown}" no es un issue (#n) ni un documento que exista.`;
  if (category === 'Excuse' && !targets.some((target) => ISSUE.test(target))) return 'Una Excuse lleva su issue (#n).';
  if (category === 'Decision Record' && !targets.some((target) => target.endsWith('.md'))) return 'Un Decision Record lleva su ADR.';
  if (keptUntil && !ISSUE.test(keptUntil)) return 'Un comentario que se queda lleva el issue que lo resuelve (#n).';
  return null;
}

export function readClassification(path: string | undefined) {
  if (!path || !existsSync(path)) return fail('Falta el archivo de la clasificación.');

  const entries = readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line): Entry => {
      const [id, category = '', targets = '', keptUntil = ''] = line.split('\t').map((field) => field.trim());
      return {
        id,
        file: id.replace(/:\d+:\d+$/, ''),
        category,
        targets: targets.split(',').map((target) => target.trim()).filter(Boolean),
        keptUntil,
      };
    });

  const repeated = entries.filter(({ id }, index) => entries.findIndex((entry) => entry.id === id) !== index);
  const problems = [
    ...repeated.map(({ id }) => `${id} Está clasificado dos veces.`),
    ...entries.flatMap((entry) => {
      const problem = problemIn(entry);
      return problem ? [`${entry.id} ${problem}`] : [];
    }),
  ];
  if (problems.length > 0) fail(...problems);
  return entries;
}

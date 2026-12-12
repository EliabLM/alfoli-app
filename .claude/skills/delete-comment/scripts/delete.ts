import { readFileSync, writeFileSync } from 'node:fs';
import { readClassification } from './classification';
import { findComments, removeComments } from './comments';
import { codeFiles, fail, plural } from './repo';
import { codeChange } from './same-code';

const [path, ...zones] = process.argv.slice(2);
const entries = new Map(readClassification(path).map((entry) => [entry.id, entry]));

const found = await Promise.all(
  (await codeFiles(zones)).map(async (file) => {
    const code = readFileSync(file, 'utf8');
    const comments = await findComments(file, code);
    return { file, code, comments: comments.map((comment) => ({ ...comment, id: `${file}:${comment.line}:${comment.column}` })) };
  }),
);

const ids = new Set(found.flatMap(({ comments }) => comments.map(({ id }) => id)));
const mismatches = [
  ...[...ids].filter((id) => !entries.has(id)).map((id) => `${id} Falta clasificar este comentario.`),
  ...[...entries.keys()].filter((id) => !ids.has(id)).map((id) => `${id} No hay un comentario ahí.`),
];
if (mismatches.length > 0) fail(...mismatches);

const cleaned: { file: string; after: string }[] = [];
const blocked: string[] = [];
let deleted = 0;

for (const { file, code, comments } of found) {
  const removable = comments.filter(({ id }) => !entries.get(id)?.keptUntil);
  if (removable.length === 0) continue;

  const after = removeComments(file, code, removable);
  const change = await codeChange(file, code, after);
  if (change) {
    const culprits = [];
    for (const comment of removable) {
      if (await codeChange(file, code, removeComments(file, code, [comment]))) culprits.push(comment.id);
    }
    blocked.push(...(culprits.length > 0 ? culprits.map((id) => `${id} Borrarlo cambia el código.`) : [change]));
  }
  cleaned.push({ file, after });
  deleted += removable.length;
}

if (blocked.length > 0) fail(...blocked);
for (const { file, after } of cleaned) writeFileSync(file, after);
console.log(
  `Se borraron ${plural(deleted, 'comentario', 'comentarios')} en ${plural(cleaned.length, 'archivo', 'archivos')}. Baje la base con pnpm lint:prune.`,
);

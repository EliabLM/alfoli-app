import { readFileSync } from 'node:fs';
import { findComments, removeComments } from './comments';
import { codeFiles, plural } from './repo';

const oneLine = (comment: string) =>
  comment
    .replace(/^\/\*+|\*+\/$|^\/\/+/g, '')
    .replace(/\n\s*\*?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

let comments = 0;
let files = 0;
let lines = 0;

for (const file of await codeFiles(process.argv.slice(2))) {
  const code = readFileSync(file, 'utf8');
  const found = await findComments(file, code);
  if (found.length === 0) continue;

  for (const { line, column, start, end } of found) console.log(`${file}:${line}:${column}\t${oneLine(code.slice(start, end))}`);
  comments += found.length;
  files += 1;
  lines += code.split('\n').length - removeComments(file, code, found).split('\n').length;
}

console.log(
  `\n${plural(comments, 'comentario', 'comentarios')} en ${plural(files, 'archivo', 'archivos')}. Se irían ${plural(lines, 'línea', 'líneas')}.`,
);

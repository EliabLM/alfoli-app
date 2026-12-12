import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { BASELINE_FILE, parseBaseline, totalComments } from './baseline';

const [ref] = process.argv.slice(2);

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
const existsInRef = (file: string) => git('ls-tree', '--name-only', ref, '--', file) !== '';

const before = existsInRef(BASELINE_FILE) ? totalComments(parseBaseline(git('show', `${ref}:${BASELINE_FILE}`))) : Infinity;
const after = existsSync(BASELINE_FILE) ? totalComments(parseBaseline(readFileSync(BASELINE_FILE, 'utf8'))) : 0;

if (after > before) {
  console.error(`La base de comentarios sube de ${before} a ${after} frente a ${ref}. Solo puede bajar: quite los comentarios nuevos.`);
  process.exitCode = 1;
} else {
  console.log(`Base de comentarios: ${before === Infinity ? 'ninguna' : before} en ${ref}, ${after} aquí.`);
}

import { ESLint } from 'eslint';
import ts from 'typescript';
import { RULE_ID } from '../../../../scripts/lint/no-comments';

export type CommentRange = { line: number; column: number; start: number; end: number };

const eslint = new ESLint({ allowInlineConfig: false, ruleFilter: ({ ruleId }) => ruleId === RULE_ID });

export async function findComments(file: string, code: string): Promise<CommentRange[]> {
  const lineStarts = [0, ...Array.from(code.matchAll(/\n/g), ({ index }) => index + 1)];
  const offset = (line: number, column: number) => lineStarts[line - 1] + column - 1;

  const [{ messages }] = await eslint.lintText(code, { filePath: file });
  const fatal = messages.find((message) => message.fatal);
  if (fatal) throw new Error(`${file}:${fatal.line} ${fatal.message}`);

  return messages
    .filter(({ messageId }) => messageId === 'comment')
    .map(({ line, column, endLine = line, endColumn = column }) => ({
      line,
      column,
      start: offset(line, column),
      end: offset(endLine, endColumn),
    }));
}

export const parse = (file: string, code: string) =>
  ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.TSX);

function emptyJsxContainers(file: string, code: string) {
  const containers: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxExpression(node) && !node.expression) containers.push(node);
    ts.forEachChild(node, visit);
  };
  visit(parse(file, code));
  return containers.map((node) => ({ start: node.getStart(), end: node.end }));
}

const keepNewlines = (text: string) => text.replace(/[^\n]/g, '');

export const blankComments = (code: string, comments: CommentRange[]) =>
  comments.reduceRight(
    (text, { start, end }) => text.slice(0, start) + text.slice(start, end).replace(/[^\n]/g, ' ') + text.slice(end),
    code,
  );

export function removeComments(file: string, code: string, comments: CommentRange[]) {
  const blanked = blankComments(code, comments);
  const containers = emptyJsxContainers(file, code).filter(({ start, end }) => /^\{\s*\}$/.test(blanked.slice(start, end)));
  const inContainer = ({ start, end }: CommentRange) =>
    containers.some((container) => container.start <= start && end <= container.end);
  const ranges = [...containers, ...comments.filter((comment) => !inContainer(comment))].sort((a, b) => a.start - b.start);

  const touched = new Set<number>();
  const text = ranges.reduceRight((rest, { start, end }) => {
    const firstLine = code.slice(0, start).split('\n').length - 1;
    const lineCount = code.slice(start, end).split('\n').length;
    for (let line = firstLine; line < firstLine + lineCount; line += 1) touched.add(line);
    const spaced = rest[start - 1] === ' ' && rest[end] === ' ' && !containers.some((container) => container.start === start);
    return rest.slice(0, start) + keepNewlines(rest.slice(start, end)) + rest.slice(spaced ? end + 1 : end);
  }, code);

  const kept: string[] = [];
  let removedAbove = false;
  for (const [index, line] of text.split('\n').entries()) {
    const previous = kept.at(-1);
    const blank = line.trim() === '';
    if (touched.has(index) && blank) {
      removedAbove = true;
      continue;
    }
    if (removedAbove && blank && (previous === undefined || previous.trim() === '' || /[{([]$/.test(previous))) continue;
    if (removedAbove && previous?.trim() === '' && /^\s*[})\]]/.test(line)) kept.pop();
    kept.push(touched.has(index) ? line.trimEnd() : line);
    removedAbove = false;
  }
  return kept.join('\n');
}

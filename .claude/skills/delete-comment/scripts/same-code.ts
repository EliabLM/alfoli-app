import ts from 'typescript';
import { blankComments, findComments, parse } from './comments';

type Token = { text: string; start: number };

const isEmptyJsxContainer = (node: ts.Node) => ts.isJsxExpression(node) && !node.expression;

function tokens(file: string, code: string) {
  const source = parse(file, code);
  const found: Token[] = [];
  const add = (start: number, end: number) => {
    const text = code.slice(start, end);
    if (text.trim()) found.push({ text: text.trim(), start: start + text.length - text.trimStart().length });
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) return;
    if (isEmptyJsxContainer(node)) return add(node.getStart(source) + 1, node.end - 1);
    const children = node.getChildren(source);
    if (children.length > 0) {
      children.forEach(visit);
    } else {
      add(node.pos, node.getStart(source));
      add(node.getStart(source), node.end);
    }
  };
  visit(source);
  return found;
}

const compiled = (file: string, code: string) =>
  ts.transpileModule(code, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      removeComments: true,
      verbatimModuleSyntax: true,
    },
  }).outputText;

export async function codeChange(file: string, before: string, after: string): Promise<string | null> {
  const [old, current] = await Promise.all(
    [before, after].map(async (code) => blankComments(code, await findComments(file, code))),
  );
  const oldTokens = tokens(file, old);
  const currentTokens = tokens(file, current);
  const length = Math.max(oldTokens.length, currentTokens.length);
  for (let index = 0; index < length; index += 1) {
    if (oldTokens[index]?.text === currentTokens[index]?.text) continue;
    const line = after.slice(0, currentTokens[index]?.start ?? after.length).split('\n').length;
    return `${file}:${line} El código cambió: antes "${oldTokens[index]?.text ?? ''}", ahora "${currentTokens[index]?.text ?? ''}".`;
  }
  if (compiled(file, old) !== compiled(file, current)) return `${file} El código compilado cambió.`;
  return null;
}

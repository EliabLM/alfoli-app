export type CommitMessage = {
  sha: string;
  parents: number;
  authorEmail: string;
  message: string;
};

export type LongLine = {
  sha: string;
  line: number;
  length: number;
  text: string;
};

const MAX = 72;
const DEPENDABOT_EMAIL = /^(?:\d+\+)?dependabot\[bot\]@users\.noreply\.github\.com$/;
const CO_AUTHOR = /^co-authored-by:/i;
const LONE_LINK = /^\s*<?https?:\/\/\S+$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

const graphemes = new Intl.Segmenter('es', { granularity: 'grapheme' });

const lengthOf = (line: string) => [...graphemes.segment(line)].length;

const isExemptLine = (line: string) => CO_AUTHOR.test(line) || LONE_LINK.test(line);

const isExemptCommit = ({ parents, authorEmail }: CommitMessage) => parents > 1 || DEPENDABOT_EMAIL.test(authorEmail);

export function checkCommitLines(commits: CommitMessage[]): LongLine[] {
  return commits
    .filter((commit) => !isExemptCommit(commit))
    .flatMap(({ sha, message }) =>
      message.split('\n').flatMap((raw, index) => {
        const text = raw.trimEnd();
        const length = lengthOf(text);
        return length > MAX && !isExemptLine(text) ? [{ sha, line: index + 1, length, text }] : [];
      }),
    );
}

const printable = (text: string) =>
  text.replace(CONTROL_CHARACTERS, ' ').replace(/:(?=:)/g, ':\u200b').replaceAll('##[', '##\u200b[');

export function formatCommitLinesReport(problems: LongLine[]): string {
  if (problems.length === 0) return `Ninguna línea de commit pasa de ${MAX} caracteres.`;
  return [
    `Hay líneas de commit de más de ${MAX} caracteres. La línea 1 es el asunto.`,
    '',
    ...problems.map(
      ({ sha, line, length, text }) => `- ${sha.slice(0, 7)}, línea ${line}, ${length} caracteres: ${printable(text)}`,
    ),
    '',
    'Parte la línea con «git commit --amend» (último commit) o «git rebase -i origin/main» (commits anteriores) y vuelve a subir con «git push --force-with-lease».',
  ].join('\n');
}

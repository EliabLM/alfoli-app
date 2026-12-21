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

export function checkCommitLines(commits: CommitMessage[]): LongLine[] {
  return commits.length === 0 ? [] : [];
}

export function formatCommitLinesReport(problems: LongLine[]): string {
  return problems.length === 0 ? '' : '';
}

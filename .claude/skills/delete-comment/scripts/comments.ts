export type CommentRange = { line: number; column: number; start: number; end: number };

export async function findComments(_file: string, _code: string): Promise<CommentRange[]> {
  return [];
}

export function removeComments(_file: string, code: string, _comments: CommentRange[]) {
  return code;
}

import { RULE_ID } from './no-comments';

export const BASELINE_FILE = 'eslint-suppressions.json';
export const LOWER_COMMAND = 'pnpm lint:prune';

type Baseline = Record<string, Record<string, { count: number }>>;

export const parseBaseline = (json: string): Baseline => JSON.parse(json);

export const totalComments = (baseline: Baseline) =>
  Object.values(baseline).reduce((total, rules) => total + (rules[RULE_ID]?.count ?? 0), 0);

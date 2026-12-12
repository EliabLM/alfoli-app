import type { Rule } from 'eslint';

export const RULE_ID = 'alfoli/no-comments';

export const noComments: Rule.RuleModule = {
  meta: { type: 'suggestion', schema: [], messages: {} },
  create: () => ({}),
};

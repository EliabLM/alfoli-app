import { appendFileSync } from 'node:fs';
import { checkPrEvidence, formatPrEvidenceReport } from './pr-evidence.ts';

const result = checkPrEvidence({
  title: process.env.PR_TITLE ?? '',
  body: process.env.PR_BODY ?? '',
  author: process.env.PR_AUTHOR ?? '',
});
const report = formatPrEvidenceReport(result);

console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
process.exitCode = result.ok ? 0 : 1;

import { checkClientReferences } from './client-references';

const problems = checkClientReferences(process.cwd());

if (problems.length > 0) {
  console.error('La compilación salió mal: hay referencias de cliente que no están en el manifiesto de su página (issue #354).');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log('Referencias de cliente: todas están en el manifiesto de su página.');

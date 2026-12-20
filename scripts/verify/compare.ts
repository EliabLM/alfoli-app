export type ComparePlan = { root: string; base: string; script: string; outDir: string };

export type CompareDeps = {
  resetDirectory: (directory: string) => void;
  addWorktree: (commit: string) => Promise<string>;
  removeWorktree: (path: string) => Promise<void>;
  up: (root: string) => Promise<void>;
  down: (root: string) => Promise<void>;
  runScript: (script: string, outDir: string) => Promise<void>;
  log: (line: string) => void;
};

async function serveAndRun(root: string, script: string, outDir: string, deps: CompareDeps): Promise<void> {
  try {
    await deps.up(root);
    await deps.runScript(script, outDir);
  } finally {
    await deps.down(root);
  }
}

export async function runCompare(plan: ComparePlan, deps: CompareDeps): Promise<void> {
  const before = `${plan.outDir}/antes`;
  const after = `${plan.outDir}/despues`;
  deps.resetDirectory(before);
  deps.resetDirectory(after);

  deps.log(`Antes: el commit ${plan.base} en un worktree temporal.`);
  const worktree = await deps.addWorktree(plan.base);
  try {
    await serveAndRun(worktree, plan.script, before, deps);
  } finally {
    await deps.removeWorktree(worktree);
  }

  deps.log('Después: este worktree.');
  await serveAndRun(plan.root, plan.script, after, deps);
}

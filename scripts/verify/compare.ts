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

export async function runCompare(plan: ComparePlan, deps: CompareDeps): Promise<void> {
  void plan;
  void deps;
}

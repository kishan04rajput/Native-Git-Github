// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { getFileChanges } from "@/git/file-commands";
import { getAncestors, getChangedPaths, getCurrentBranch, sortByAge } from "@/git/repository";
import type { CommitStore, Repository } from "@/git/types";

/**
 * Says what still differs from the goal, without saying how to fix it. An empty list means the
 * goal is reached. Hashes and messages don't matter, only files and the shape of the history.
 */
export function describeDifferences(repository: Repository, goal: Repository): string[] {
  const numberHistory = createHistoryNumbering();
  const goalBranch = getCurrentBranch(goal);
  const currentBranch = getCurrentBranch(repository);

  if (repository.pendingOperation) {
    return [`The ${repository.pendingOperation.kind} isn't finished yet.`];
  }

  const missingBranches = Object.keys(goal.branches).filter((name) => !(name in repository.branches));
  const extraBranches = Object.keys(repository.branches).filter((name) => !(name in goal.branches));
  const sharedBranches = Object.keys(goal.branches).filter((name) => name in repository.branches);
  const { stagedPaths, unstagedPaths } = getFileChanges(repository);

  return [
    ...missingBranches.map((name) => `The goal has a branch \`${name}\`. You don't.`),
    ...extraBranches.map((name) => `You have a branch \`${name}\`. The goal doesn't.`),
    ...sharedBranches.flatMap((name) => {
      const commitId = repository.branches[name];
      const goalId = goal.branches[name];
      if (numberHistory(repository.commits, commitId) === numberHistory(goal.commits, goalId)) return [];
      const files = repository.commits[commitId].tree;
      const goalFiles = goal.commits[goalId].tree;
      const differentPaths = getChangedPaths(files, goalFiles);
      const rewrittenPath = differentPaths.find((path) => path in files && path in goalFiles);
      if (rewrittenPath) {
        return [`On \`${name}\`, \`${rewrittenPath}\` doesn't say what it says in the goal.`];
      }
      return differentPaths.length === 0
        ? [`\`${name}\` has the right files, but a different history.`]
        : [`\`${name}\` isn't where the goal has it.`];
    }),
    ...(stagedPaths.length + unstagedPaths.length > 0 ? ["You have work that isn't committed."] : []),
    ...(currentBranch !== goalBranch
      ? [`${currentBranch ? `You are on \`${currentBranch}\`` : "You aren't on a branch"}. The goal ends on \`${goalBranch}\`.`]
      : []),
  ];
}

/** Gives two commits the same number when their files match, and so do those of all their ancestors. */
function createHistoryNumbering() {
  const numbers = new Map<string, number>();
  return (commits: CommitStore, tipId: string): number => {
    const numberById: Record<string, number> = {};
    for (const commitId of sortByAge(commits, [...getAncestors(commits, tipId)])) {
      const { tree, parents } = commits[commitId];
      const history = JSON.stringify([
        Object.entries(tree).sort(([first], [second]) => (first < second ? -1 : 1)),
        parents.map((parentId) => numberById[parentId]).sort(),
      ]);
      if (!numbers.has(history)) numbers.set(history, numbers.size);
      numberById[commitId] = numbers.get(history)!;
    }
    return numberById[tipId];
  };
}

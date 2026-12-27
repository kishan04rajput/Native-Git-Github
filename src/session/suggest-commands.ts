// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { getAncestors, getCurrentBranch, getHeadCommitId, isAncestor } from "@/git/repository";
import type { Repository } from "@/git/types";

const EVENTS = [
  "Hear a knock",
  "Open the window",
  "Follow the music",
  "Miss the last train",
  "Find an old key",
  "Tell the truth",
];
const BRANCH_NAMES = ["what-if", "another-way", "detour", "long-shot", "day-dream"];

/** Commands that do something visible from where the person is right now. */
export function suggestCommands(repository: Repository): string[] {
  const headCommitId = getHeadCommitId(repository);
  const currentBranch = getCurrentBranch(repository);
  const suggestions = [`git commit -m "${EVENTS[repository.sequence % EVENTS.length]}"`];
  if (!headCommitId) return suggestions;

  const unmergedBranch = Object.keys(repository.branches).find(
    (name) => !isAncestor(repository.commits, repository.branches[name], headCommitId),
  );
  const unusedName = BRANCH_NAMES.find((name) => !(name in repository.branches));

  if (currentBranch !== "main" && "main" in repository.branches) suggestions.push("git switch main");
  else if (unmergedBranch) suggestions.push(`git merge ${unmergedBranch}`);
  if (unusedName && currentBranch === "main") suggestions.push(`git switch -c ${unusedName}`);
  if (getAncestors(repository.commits, headCommitId).size > 2) {
    suggestions.push("git reset --hard HEAD~1");
  }
  return suggestions;
}

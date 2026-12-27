// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import {
  parseArguments,
  refuseArguments,
  refuseExtraNames,
  requireNoPendingOperation,
  succeed,
  toOutput,
  type Command,
} from "./command-helpers";
import { getFileChanges, showStatus } from "./file-commands";
import {
  checkOutTree,
  getChangedPaths,
  getCurrentBranch,
  getHeadTree,
  getSubject,
  mergeTrees,
  requireHeadCommitId,
} from "./repository";
import { CommandError, type CommandResult, type FileTree, type Repository } from "./types";

export const manageStashes: Command = (repository, commandArguments) => {
  const [action, ...actionArguments] = commandArguments;
  if (action === undefined || action.startsWith("-")) {
    return pushStash(repository, commandArguments);
  }
  switch (action) {
    case "push":
      return pushStash(repository, actionArguments);
    case "list":
      refuseArguments(actionArguments);
      return succeed(
        repository,
        repository.stashes
          .map(({ description }, position) => `stash@{${position}}: ${description}`)
          .join("\n"),
      );
    case "pop":
      return applyStash(repository, actionArguments, true);
    case "apply":
      return applyStash(repository, actionArguments, false);
    case "drop":
      return dropStash(repository, requireStashPosition(repository, actionArguments));
    default:
      throw new CommandError(
        `error: git stash ${action} isn't simulated here`,
        "Use git stash, git stash list, pop, apply or drop.",
      );
  }
};

const pushStash: Command = (repository, commandArguments) => {
  const { values, positionals } = parseArguments(commandArguments, {
    valueFlags: ["--message"],
    aliases: { "-m": "--message" },
  });
  if (positionals.length > 0) {
    throw new CommandError(
      "Stashing only some files isn't simulated here.",
      "Use git stash to put every tracked change aside.",
    );
  }
  requireNoPendingOperation(repository);
  const baseCommitId = requireHeadCommitId(repository);
  const headTree = getHeadTree(repository);
  const tree: FileTree = Object.fromEntries(
    Object.entries(repository.workingTree).filter(([path]) => path in repository.index),
  );
  const hasChanges =
    getChangedPaths(headTree, repository.index).length > 0 ||
    getChangedPaths(headTree, tree).length > 0;
  if (!hasChanges) {
    const hasNewFiles = getFileChanges(repository).unstagedPaths.length > 0;
    return {
      ...succeed(repository),
      output: [
        ...toOutput("No local changes to save"),
        ...toOutput(hasNewFiles ? "New files stay put until you git add them." : "", "hint"),
      ],
    };
  }

  const place = getCurrentBranch(repository) ?? "(no branch)";
  const message = values["--message"]?.trim();
  const description = message
    ? `On ${place}: ${message}`
    : `WIP on ${place}: ${baseCommitId} ${getSubject(repository.commits[baseCommitId].message)}`;
  return succeed(
    {
      ...checkOutTree(repository, headTree),
      stashes: [{ description, baseCommitId, tree }, ...repository.stashes],
    },
    `Saved working directory and index state ${description}`,
  );
};

function requireStashPosition(repository: Repository, commandArguments: string[]): number {
  const { positionals } = parseArguments(commandArguments, {});
  refuseExtraNames(positionals, 1);
  if (repository.stashes.length === 0) throw new CommandError("No stash entries found.");
  const name = positionals[0] ?? "stash@{0}";
  const position = Number(/^(?:stash@\{(\d+)\}|(\d+))$/.exec(name)?.slice(1).find(Boolean));
  if (!(position in repository.stashes)) {
    throw new CommandError(
      `error: ${name} is not a valid reference`,
      "See what you have put aside with git stash list.",
    );
  }
  return position;
}

function applyStash(
  repository: Repository,
  commandArguments: string[],
  dropsAfterwards: boolean,
): CommandResult {
  requireNoPendingOperation(repository);
  const position = requireStashPosition(repository, commandArguments);
  const stash = repository.stashes[position];
  const { index, workingTree } = repository;
  const { tree, conflictedPaths } = mergeTrees(
    repository.commits[stash.baseCommitId].tree,
    index,
    stash.tree,
    { ours: "Updated upstream", theirs: "Stashed changes" },
  );

  const updatedPaths = getChangedPaths(index, tree);
  const editedPath = updatedPaths.find((path) => workingTree[path] !== index[path]);
  if (editedPath) {
    throw new CommandError(
      `error: your changes to '${editedPath}' would be overwritten by the stash`,
      "Commit them first, then try again. Your stash is safe.",
    );
  }
  if (conflictedPaths.length > 0) {
    throw new CommandError(
      conflictedPaths
        .map((path) => `CONFLICT (content): Merge conflict in ${path}`)
        .join("\n"),
      "This branch changed the same file. Real Git would write both versions into it and keep the stash. Here nothing has changed, and your stash is safe.",
    );
  }

  const restoredFiles: Record<string, string> = { ...workingTree };
  const restoredIndex: Record<string, string> = { ...index };
  for (const path of updatedPaths) {
    if (path in tree) restoredFiles[path] = tree[path];
    else delete restoredFiles[path];
    // Edits come back unstaged. Only files Git didn't know yet stay staged.
    if (!(path in index)) restoredIndex[path] = tree[path];
  }
  const restoredRepository = { ...repository, workingTree: restoredFiles, index: restoredIndex };
  const { output } = showStatus(restoredRepository, []);
  if (!dropsAfterwards) return { repository: restoredRepository, output, succeeded: true };

  const dropped = dropStash(restoredRepository, position);
  return { ...dropped, output: [...output, ...dropped.output] };
}

function dropStash(repository: Repository, position: number): CommandResult {
  return succeed(
    {
      ...repository,
      stashes: repository.stashes.filter((_, candidate) => candidate !== position),
    },
    `Dropped stash@{${position}} (${repository.stashes[position].description})`,
  );
}

// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { getFileChanges } from "@/git/file-commands";
import {
  getAncestors,
  getChangedPaths,
  getCurrentBranch,
  getHeadCommitId,
  getHeadTree,
  resolveRevision,
} from "@/git/repository";
import { runCommand, splitWords } from "@/git/run-command";
import type { CommitStore, RemoteRepository, Repository } from "@/git/types";

export interface ResetOption {
  mode: "--soft" | "--mixed" | "--hard";
  /** True for the mode that was typed, or for --mixed when none was. */
  isChosen: boolean;
  effect: string;
}

export interface CommandPreview {
  /** What the repository would look like after pressing Enter. */
  repository: Repository;
  /** The same in words, with names in backticks. */
  summary: string;
  /** All three kinds of `git reset` next to each other. Empty for every other command. */
  resetOptions: ResetOption[];
}

/** Runs the command on a copy. Returns null when it would fail or change nothing. */
export function previewCommand(repository: Repository, input: string): CommandPreview | null {
  if (input.trim() === "") return null;
  const result = runCommand(repository, input);
  if (result.repository === repository) return null;
  const { repository: next, messageCount } = acceptMessages(result.repository);

  const sentences = describeOutcome(repository, next, input);
  if (messageCount > 0) {
    sentences.unshift(
      messageCount === 1 ? "Git asks for a message." : `Git asks for ${messageCount} messages.`,
    );
  }
  const resetOptions = compareResets(repository, input);
  if (sentences.length === 0 && resetOptions.length === 0) return null;

  const errorLine = result.output.find(({ tone }) => tone === "error")?.text;
  if (!result.succeeded && !next.pendingOperation && errorLine) {
    sentences.push(`Then Git stops: ${errorLine.replace(/^(fatal|error): /, "")}`);
  }
  return { repository: next, summary: sentences.join(" "), resetOptions };
}

/** Keeps every message that Git suggests, to see where the rebase ends up. */
function acceptMessages(repository: Repository): { repository: Repository; messageCount: number } {
  let next = repository;
  let messageCount = 0;
  while (next.editor?.file === "COMMIT_EDITMSG") {
    messageCount += 1;
    const { repository: accepted } = runCommand(next, next.editor.text);
    // Nothing is left of a message that starts with #, so Git keeps waiting for another one.
    if (accepted === next) break;
    next = accepted;
  }
  return { repository: next, messageCount };
}

function describeOutcome(current: Repository, next: Repository, input: string): string[] {
  if (!current.isInitialized && next.isInitialized) return ["Git starts watching this folder."];

  if (next.editor) {
    return next.editor.file === "git-rebase-todo"
      ? ["Git opens a list of commits for you to edit. Nothing changes yet."]
      : [];
  }

  const { pendingOperation } = next;
  if (pendingOperation && pendingOperation.incomingCommitId !== current.pendingOperation?.incomingCommitId) {
    return [
      `The ${pendingOperation.kind} stops halfway: ${listNames(pendingOperation.conflictedPaths)} changed on both sides.`,
    ];
  }
  if (current.pendingOperation && !pendingOperation) {
    const { kind, originalCommitId } = current.pendingOperation;
    if (getHeadCommitId(next) === originalCommitId) return [`The ${kind} is called off.`];
  }

  const historySentences = [
    ...describeLabels(current, next),
    ...describeMove(current, next),
    ...describeCommits(current, next),
    ...describeGitHub(current, next),
  ];
  const lostEditSentences = input.trim().startsWith("git") ? describeLostEdits(current, next) : [];
  const sentences = [...historySentences, ...lostEditSentences];
  return sentences.length > 0 ? sentences : describeFiles(current, next);
}

function describeMove(current: Repository, next: Repository): string[] {
  // A rebase that finishes returns to its branch by itself.
  if (current.pendingOperation) return [];
  const branch = getCurrentBranch(next);
  if (branch) return branch === getCurrentBranch(current) ? [] : [`You move to \`${branch}\`.`];
  const commitId = getHeadCommitId(next)!;
  return commitId === getHeadCommitId(current) && !getCurrentBranch(current)
    ? []
    : [`You stand on \`${commitId}\`, without a branch.`];
}

function describeLabels(current: Repository, next: Repository): string[] {
  const sentences: string[] = [];
  const describeKind = (
    before: Readonly<Record<string, string>>,
    after: Readonly<Record<string, string>>,
    noun: string,
  ) => {
    for (const [name, commitId] of Object.entries(after)) {
      if (!(name in before)) sentences.push(`${noun} \`${name}\` appears.`);
      else if (before[name] !== commitId) sentences.push(`\`${name}\` moves to \`${commitId}\`.`);
    }
    for (const name of Object.keys(before)) {
      if (!(name in after)) sentences.push(`${noun} \`${name}\` is deleted.`);
    }
  };
  describeKind(current.branches, next.branches, "Branch");
  describeKind(current.tags, next.tags, "Tag");
  // After a push, what happens on GitHub says it all.
  if (current.remote === next.remote) {
    describeKind(current.remoteTracking, next.remoteTracking, "Remote branch");
  }
  return sentences;
}

function describeCommits(current: Repository, next: Repository): string[] {
  const currentIds = getVisibleCommitIds(current);
  const nextIds = getVisibleCommitIds(next);
  const arrivingIds = [...nextIds].filter((commitId) => !currentIds.has(commitId));
  const revivedCount = arrivingIds.filter((commitId) => commitId in current.commits).length;
  const newCount = arrivingIds.length - revivedCount;
  const lostCount = [...currentIds].filter((commitId) => !nextIds.has(commitId)).length;
  return [
    ...describeCount(newCount, "is added", "are added"),
    ...describeCount(revivedCount, "comes back from the void", "come back from the void"),
    ...describeCount(lostCount, "falls into the void", "fall into the void"),
  ];
}

function describeGitHub(current: Repository, next: Repository): string[] {
  if (!current.original || !next.original) {
    return describeRemote(current.remote, next.remote, "GitHub");
  }
  if (!current.original.isConnected && next.original.isConnected) {
    return ["Your machine gets to know the original as `upstream`."];
  }
  return [
    ...describeRemote(current.original, next.original, "The original"),
    ...describeRemote(current.remote, next.remote, "Your fork"),
  ];
}

function describeRemote(
  current: RemoteRepository | null,
  next: RemoteRepository | null,
  owner: string,
): string[] {
  if (!next || next === current) return [];
  if (!current) return ["This repository gets connected to GitHub."];

  const branchSentences = Object.entries(next.branches)
    .filter(([name, commitId]) => current.branches[name] !== commitId)
    .map(([name, commitId]) =>
      name in current.branches
        ? `${owner}'s \`${name}\` moves to \`${commitId}\`.`
        : `${owner} gets the branch \`${name}\`.`,
    );
  const nextIds = getReachableIds(next.commits, Object.values(next.branches));
  const lostCount = [...getReachableIds(current.commits, Object.values(current.branches))].filter(
    (commitId) => !nextIds.has(commitId),
  ).length;
  const pullRequestSentences = next.pullRequests
    .filter(({ number, state }) => current.pullRequests[number - 1]?.state !== state)
    .map(({ number, state }) =>
      state === "open" ? `Pull request #${number} opens.` : `Pull request #${number} is merged.`,
    );
  return [
    ...pullRequestSentences,
    ...branchSentences,
    ...describeCount(lostCount, "disappears from GitHub", "disappear from GitHub"),
  ];
}

function describeFiles(current: Repository, next: Repository): string[] {
  if (next.stashes.length > current.stashes.length) return ["Your unfinished work is put aside."];
  if (next.stashes.length < current.stashes.length) {
    return next.workingTree === current.workingTree
      ? ["A stash is thrown away."]
      : ["Your unfinished work comes back."];
  }
  const writtenPaths = getChangedPaths(current.workingTree, next.workingTree);
  const { stagedPaths: currentPaths } = getFileChanges(current);
  const stagedPaths = getChangedPaths(current.index, next.index);
  const headTree = getHeadTree(next);
  const unstagedPaths = stagedPaths.filter(
    (path) => currentPaths.includes(path) && next.index[path] === headTree[path],
  );
  const newlyStagedPaths = stagedPaths.filter((path) => !unstagedPaths.includes(path));
  return [
    ...(writtenPaths.length > 0 ? [`${listNames(writtenPaths)} changes on disk.`] : []),
    ...(newlyStagedPaths.length > 0 ? [`Staged: ${listNames(newlyStagedPaths)}.`] : []),
    ...(unstagedPaths.length > 0 ? [`No longer staged: ${listNames(unstagedPaths)}.`] : []),
  ];
}

/** Edits that were never committed or stashed are the one thing Git can't bring back. */
function describeLostEdits(current: Repository, next: Repository): string[] {
  const headTree = getHeadTree(current);
  const keptTrees = [
    next.workingTree,
    next.index,
    getHeadTree(next),
    ...next.stashes.map(({ tree }) => tree),
  ];
  const lostPaths = getChangedPaths(headTree, current.workingTree).filter((path) => {
    const content = current.workingTree[path];
    return content !== undefined && keptTrees.every((tree) => tree[path] !== content);
  });
  return lostPaths.length > 0
    ? [`Your uncommitted edits to ${listNames(lostPaths)} are gone for good.`]
    : [];
}

const RESET_MODES: ResetOption["mode"][] = ["--soft", "--mixed", "--hard"];

function compareResets(repository: Repository, input: string): ResetOption[] {
  // What is typed into an editor isn't a command.
  if (repository.editor) return [];
  const [program, name, ...commandArguments] = splitWords(input);
  if (program !== "git" || name !== "reset") return [];

  const isMode = (word: string): word is ResetOption["mode"] =>
    RESET_MODES.some((mode) => mode === word);
  const chosenMode = commandArguments.filter(isMode).at(-1) ?? "--mixed";
  const target = commandArguments.filter((word) => !isMode(word)).join(" ");
  // With names of files there is nothing to compare: only the default mode takes them.
  if (target && !resolveRevision(repository, target)) return [];
  const options = RESET_MODES.map((mode) => {
    const { repository: next, succeeded } = runCommand(repository, `git reset ${mode} ${target}`);
    const effects = succeeded ? describeReset(repository, next) : ["Git refuses this one right now"];
    return { mode, isChosen: mode === chosenMode, effects };
  });
  if (options.every(({ effects }) => effects.length === 0)) return [];
  return options.map(({ effects, ...option }) => ({
    ...option,
    effect: effects.length > 0 ? effects.join(". ") : "Nothing left to do in your files",
  }));
}

function describeReset(current: Repository, next: Repository): string[] {
  const { index, workingTree } = next;
  const { stagedPaths, unstagedPaths } = getFileChanges(next);
  const writtenPaths = getChangedPaths(current.workingTree, workingTree);
  const groups: [description: string, paths: string[]][] = [
    ["Kept and staged", stagedPaths.filter((path) => path in index)],
    ["Staged as deleted", stagedPaths.filter((path) => !(path in index))],
    ["Kept, not staged", unstagedPaths.filter((path) => path in workingTree)],
    ["Missing from your files", unstagedPaths.filter((path) => !(path in workingTree))],
    ["Erased from your files", writtenPaths.filter((path) => !(path in workingTree))],
    ["Written to your files", writtenPaths.filter((path) => path in workingTree)],
  ];
  return groups
    .filter(([, paths]) => paths.length > 0)
    .map(([description, paths]) => `${description}: ${listNames(paths)}`);
}

function getVisibleCommitIds(repository: Repository): Set<string> {
  const { commits, branches, remoteTracking, tags } = repository;
  const headCommitId = getHeadCommitId(repository);
  return getReachableIds(commits, [
    ...Object.values(branches),
    ...Object.values(remoteTracking),
    ...Object.values(tags),
    ...(headCommitId ? [headCommitId] : []),
  ]);
}

function getReachableIds(commits: CommitStore, startIds: string[]): Set<string> {
  return new Set(startIds.flatMap((commitId) => [...getAncestors(commits, commitId)]));
}

function describeCount(count: number, singular: string, plural: string): string[] {
  if (count === 0) return [];
  return [count === 1 ? `1 commit ${singular}.` : `${count} commits ${plural}.`];
}

const MAX_LISTED_NAMES = 3;

function listNames(names: string[]): string {
  const listed = names.slice(0, MAX_LISTED_NAMES).map((name) => `\`${name}\``);
  const hiddenCount = names.length - listed.length;
  return [...listed, ...(hiddenCount > 0 ? [`${hiddenCount} more`] : [])].join(", ");
}

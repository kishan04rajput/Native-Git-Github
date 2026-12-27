// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import {
  CommandError,
  type Commit,
  type CommitStore,
  type FileTree,
  type Repository,
} from "./types";

export function createRepository(
  options: Partial<Pick<Repository, "isInitialized" | "stagesChangesAutomatically">> = {},
): Repository {
  return {
    isInitialized: options.isInitialized ?? false,
    commits: {},
    branches: {},
    tags: {},
    head: { kind: "branch", name: "main" },
    previousPlace: null,
    workingTree: {},
    index: {},
    reflog: [],
    stashes: [],
    pendingOperation: null,
    editor: null,
    remote: null,
    original: null,
    remoteTracking: {},
    upstreamBranches: [],
    stagesChangesAutomatically: options.stagesChangesAutomatically ?? false,
    sequence: 0,
  };
}

/** Returns null while the current branch has no commits yet. */
export function getHeadCommitId(repository: Repository): string | null {
  return repository.head.kind === "detached"
    ? repository.head.commitId
    : (repository.branches[repository.head.name] ?? null);
}

export function requireHeadCommitId(repository: Repository): string {
  const headCommitId = getHeadCommitId(repository);
  if (!headCommitId) {
    throw new CommandError(
      `fatal: your current branch '${getCurrentBranch(repository)}' does not have any commits yet`,
    );
  }
  return headCommitId;
}

export function getCurrentBranch(repository: Repository): string | null {
  return repository.head.kind === "branch" ? repository.head.name : null;
}

export function getHeadTree(repository: Repository): FileTree {
  const headCommitId = getHeadCommitId(repository);
  return headCommitId ? repository.commits[headCommitId].tree : {};
}

export function getChangedPaths(before: FileTree, after: FileTree): string[] {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...paths].filter((path) => before[path] !== after[path]).sort();
}

export function hasConflictMarkers(content: string | undefined): boolean {
  return content?.includes("<<<<<<<") ?? false;
}

/** A conflicted file counts as resolved once a version without markers is staged. */
export function getUnresolvedPaths(repository: Repository): string[] {
  return (repository.pendingOperation?.conflictedPaths ?? []).filter((path) =>
    hasConflictMarkers(repository.index[path]),
  );
}

/** The commit itself plus everything reachable through its parents. Nothing for a missing branch. */
export function getAncestors(commits: CommitStore, startId: string | undefined): Set<string> {
  const visited = new Set<string>();
  const queue = startId ? [startId] : [];
  while (queue.length > 0) {
    const commitId = queue.pop()!;
    if (visited.has(commitId)) continue;
    visited.add(commitId);
    queue.push(...commits[commitId].parents);
  }
  return visited;
}

export function isAncestor(
  commits: CommitStore,
  possibleAncestorId: string,
  commitId: string | undefined,
): boolean {
  return getAncestors(commits, commitId).has(possibleAncestorId);
}

/** Newest shared ancestor. Sequences grow from parent to child, so the highest one wins. */
export function findMergeBase(
  commits: CommitStore,
  firstId: string,
  secondId: string,
): string | null {
  const firstAncestors = getAncestors(commits, firstId);
  const sharedAncestors = [...getAncestors(commits, secondId)].filter((commitId) =>
    firstAncestors.has(commitId),
  );
  return sortByAge(commits, sharedAncestors).at(-1) ?? null;
}

/** Commits reachable from `includedId` but not from `excludedId`, oldest first. */
export function getCommitsMissingFrom(
  commits: CommitStore,
  excludedId: string,
  includedId: string,
): string[] {
  const excluded = getAncestors(commits, excludedId);
  const missing = [...getAncestors(commits, includedId)].filter(
    (commitId) => !excluded.has(commitId),
  );
  return sortByAge(commits, missing);
}

export function sortByAge(commits: CommitStore, commitIds: string[]): string[] {
  return [...commitIds].sort(
    (first, second) => commits[first].sequence - commits[second].sequence,
  );
}

/** The first line of a message, which is all that most of Git shows. */
export function getSubject(message: string): string {
  return message.split("\n", 1)[0];
}

/** FNV-1a, shortened to the seven characters Git shows by default. */
function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let position = 0; position < text.length; position += 1) {
    hash ^= text.charCodeAt(position);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 7);
}

/** Like real Git, the id depends on the content, the message and the parents. */
export function buildCommit(
  existingCommits: CommitStore,
  details: Omit<Commit, "id">,
): Commit {
  let source = JSON.stringify(details);
  let id = hashText(source);
  while (existingCommits[id]) {
    source += "+";
    id = hashText(source);
  }
  return { id, ...details };
}

/** Adds a commit without moving any branch. */
export function addCommit(
  repository: Repository,
  details: Omit<Commit, "id" | "sequence">,
): { repository: Repository; commitId: string } {
  const sequence = repository.sequence + 1;
  const commit = buildCommit(repository.commits, { ...details, sequence });
  return {
    repository: {
      ...repository,
      sequence,
      commits: { ...repository.commits, [commit.id]: commit },
    },
    commitId: commit.id,
  };
}

/** Moves HEAD, together with the current branch when there is one. */
export function moveHead(
  repository: Repository,
  commitId: string,
  description: string,
): Repository {
  const { head } = repository;
  const movedRepository: Repository = {
    ...repository,
    reflog: [{ commitId, description }, ...repository.reflog],
  };
  return head.kind === "branch"
    ? { ...movedRepository, branches: { ...repository.branches, [head.name]: commitId } }
    : { ...movedRepository, head: { kind: "detached", commitId } };
}

/** Puts a new commit with what is staged in the place of the last one. */
export function replaceHeadCommit(
  repository: Repository,
  message: string,
  reason: string,
): { repository: Repository; commitId: string; replacedId: string } {
  const replacedCommit = repository.commits[requireHeadCommitId(repository)];
  const { repository: committedRepository, commitId } = addCommit(repository, {
    parents: replacedCommit.parents,
    message,
    tree: repository.index,
    bornOn: replacedCommit.bornOn,
  });
  return {
    repository: moveHead(committedRepository, commitId, `${reason}: ${getSubject(message)}`),
    commitId,
    replacedId: replacedCommit.id,
  };
}

/** Makes the tracked files match a commit. Untracked files stay where they are. */
export function checkOutTree(repository: Repository, tree: FileTree): Repository {
  const untrackedFiles = Object.fromEntries(
    Object.entries(repository.workingTree).filter(([path]) => !(path in repository.index)),
  );
  return { ...repository, workingTree: { ...untrackedFiles, ...tree }, index: tree };
}

export function mergeTrees(
  base: FileTree,
  ours: FileTree,
  theirs: FileTree,
  labels: { ours: string; theirs: string },
): { tree: FileTree; conflictedPaths: string[] } {
  const paths = new Set([...Object.keys(ours), ...Object.keys(theirs)]);
  const tree: Record<string, string> = {};
  const conflictedPaths: string[] = [];

  for (const path of [...paths].sort()) {
    const ourContent: string | undefined = ours[path];
    const theirContent: string | undefined = theirs[path];
    const oursIsUnchanged = ourContent === base[path];
    const theirsIsUnchanged = theirContent === base[path];

    if (ourContent !== theirContent && !oursIsUnchanged && !theirsIsUnchanged) {
      conflictedPaths.push(path);
      tree[path] = [
        `<<<<<<< ${labels.ours}`,
        ...(ourContent === undefined ? [] : [ourContent]),
        "=======",
        ...(theirContent === undefined ? [] : [theirContent]),
        `>>>>>>> ${labels.theirs}`,
      ].join("\n");
      continue;
    }

    const mergedContent = oursIsUnchanged ? theirContent : ourContent;
    if (mergedContent !== undefined) tree[path] = mergedContent;
  }

  return { tree, conflictedPaths };
}

/** Understands branches, tags, short hashes, `HEAD@{n}` and the `~n` / `^n` suffixes. */
export function resolveRevision(repository: Repository, revision: string): string | null {
  const match = /^(.+?)((?:~\d*|\^\d*)*)$/.exec(revision);
  if (!match) return null;
  const [, baseName, suffixes] = match;

  let commitId = resolveBaseName(repository, baseName);
  for (const [, operator, amountText] of suffixes.matchAll(/([~^])(\d*)/g)) {
    if (!commitId) return null;
    const amount = amountText === "" ? 1 : Number(amountText);
    if (operator === "^") {
      commitId = amount === 0 ? commitId : repository.commits[commitId].parents[amount - 1];
      continue;
    }
    for (let step = 0; step < amount && commitId; step += 1) {
      commitId = repository.commits[commitId].parents[0];
    }
  }
  return commitId ?? null;
}

function resolveBaseName(repository: Repository, name: string): string | undefined {
  if (name === "HEAD" || name === "@") return getHeadCommitId(repository) ?? undefined;

  const reflogMatch = /^(?:HEAD|@)@\{(\d+)\}$/.exec(name);
  if (reflogMatch) return repository.reflog[Number(reflogMatch[1])]?.commitId;

  // Names like "constructor" would otherwise resolve to built-in object members.
  if (name in Object.prototype) return undefined;

  const namedCommitId =
    repository.branches[name] ?? repository.tags[name] ?? repository.remoteTracking[name];
  if (namedCommitId) return namedCommitId;

  if (!/^[0-9a-f]{4,}$/.test(name)) return undefined;
  const matches = Object.keys(repository.commits).filter((commitId) =>
    commitId.startsWith(name),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function requireRevision(repository: Repository, revision: string): string {
  const commitId = resolveRevision(repository, revision);
  if (!commitId) {
    throw new CommandError(
      `fatal: '${revision}' does not match any branch, tag or commit`,
      "Use a branch name, a hash from the timeline, or something like HEAD~1.",
    );
  }
  return commitId;
}

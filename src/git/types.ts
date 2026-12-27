// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
/** File path mapped to file content. */
export type FileTree = Readonly<Record<string, string>>;

export interface Commit {
  id: string;
  parents: string[];
  message: string;
  tree: FileTree;
  /** Creation order. A child always has a higher sequence than its parents. */
  sequence: number;
  /** Branch that was checked out when the commit was created. */
  bornOn: string;
}

export type CommitStore = Readonly<Record<string, Commit>>;

export type Head =
  | { kind: "branch"; name: string }
  | { kind: "detached"; commitId: string };

export interface ReflogEntry {
  commitId: string;
  description: string;
}

/** Tracked changes that were put aside with `git stash`. */
export interface Stash {
  description: string;
  /** The commit the changes were made on. */
  baseCommitId: string;
  tree: FileTree;
}

/** One commit that a rebase, cherry-pick or revert applies again. */
export interface ReplayStep {
  action: "pick" | "reword" | "squash" | "fixup";
  commitId: string;
  /** Git asks for a message once this commit is in. */
  opensEditor: boolean;
}

/** A merge, rebase, cherry-pick or revert that stopped for a conflict or a commit message. */
export interface PendingOperation {
  kind: "merge" | "rebase" | "cherry-pick" | "revert";
  message: string;
  incomingCommitId: string;
  conflictedPaths: string[];
  /** The step that stopped, followed by the ones after it. Empty for a merge. */
  unfinishedSteps: ReplayStep[];
  originalHead: Head;
  originalCommitId: string;
}

/** A file that Git opened in an editor. It waits until the file is saved. */
export type OpenEditor =
  | { file: "git-rebase-todo"; text: string; revision: string }
  | { file: "COMMIT_EDITMSG"; text: string };

export interface PullRequest {
  number: number;
  title: string;
  headBranch: string;
  baseBranch: string;
  state: "open" | "merged";
}

export interface RemoteRepository {
  url: string;
  commits: CommitStore;
  branches: Readonly<Record<string, string>>;
  pullRequests: PullRequest[];
}

/** The repository that `remote` is a fork of. You can read it, but not push to it. */
export interface OriginalRepository extends RemoteRepository {
  /** Whether your machine knows it, by the name `upstream`. */
  isConnected: boolean;
}

export interface Repository {
  isInitialized: boolean;
  commits: CommitStore;
  branches: Readonly<Record<string, string>>;
  tags: Readonly<Record<string, string>>;
  head: Head;
  /** The branch, or the commit without one, that `-` stands for in `git switch -`. */
  previousPlace: string | null;
  workingTree: FileTree;
  index: FileTree;
  /** Newest entry first, so `HEAD@{n}` is `reflog[n]`. */
  reflog: ReflogEntry[];
  /** Newest entry first, so `stash@{n}` is `stashes[n]`. */
  stashes: readonly Stash[];
  pendingOperation: PendingOperation | null;
  editor: OpenEditor | null;
  /** Your own repository on GitHub, by the name `origin`. */
  remote: RemoteRepository | null;
  /** Only set when `remote` is a fork. */
  original: OriginalRepository | null;
  /** Last known position of each remote branch, keyed like `origin/main`. */
  remoteTracking: Readonly<Record<string, string>>;
  /** Local branches that were pushed with `-u`. */
  upstreamBranches: readonly string[];
  /** When true, `git commit` invents a small change if nothing is staged. */
  stagesChangesAutomatically: boolean;
  sequence: number;
}

export interface OutputLine {
  text: string;
  tone: "plain" | "success" | "error" | "hint";
}

export interface CommandResult {
  repository: Repository;
  output: OutputLine[];
  succeeded: boolean;
}

/** Thrown by commands that refuse to run. The repository stays untouched. */
export class CommandError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
  }
}

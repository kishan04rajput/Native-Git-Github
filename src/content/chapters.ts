// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { writeFile } from "@/git/file-commands";
import { isIgnored } from "@/git/ignore";
import { mergeAsOwner, pushAsTeammate } from "@/git/remote-commands";
import {
  createRepository,
  getAncestors,
  getHeadCommitId,
  getHeadTree,
  hasConflictMarkers,
  isAncestor,
} from "@/git/repository";
import { runCommand } from "@/git/run-command";
import type { Commit, Repository } from "@/git/types";
import { findCommitId, prepareRepository, typeInteractiveRebase } from "./prepare-repository";
import type { Chapter, StepContext } from "./types";

const REMOTE_URL = "https://github.com/you/gitTimeline.git";
const ORIGINAL_URL = "https://github.com/neighbor/gitTimeline.git";

function getHeadCommit(repository: Repository): Commit | null {
  const headCommitId = getHeadCommitId(repository);
  return headCommitId ? repository.commits[headCommitId] : null;
}

function isOnBranch(repository: Repository, name: string): boolean {
  return repository.head.kind === "branch" && repository.head.name === name;
}

function countCommitsOn(repository: Repository, branch: string): number {
  const commitId = repository.branches[branch];
  return commitId ? getAncestors(repository.commits, commitId).size : 0;
}

function hasCommitOn(repository: Repository, branch: string, message: string): boolean {
  const { commits, branches } = repository;
  return [...getAncestors(commits, branches[branch])].some((id) => commits[id].message === message);
}

/** A push can also fail for other reasons, like a typo in the name of the branch. */
function wasPushRejected({ lastCommandSucceeded, entries }: StepContext): boolean {
  const output = entries.at(-1)?.output ?? [];
  return !lastCommandSucceeded && output.some(({ text }) => text.includes("[rejected]"));
}

/** A clone of a fork. The original has moved on since the day it was forked. */
function createForkedRepository(): Repository {
  const fork = prepareRepository([
    'git commit -m "Build the porch"',
    'git commit -m "Light the lamp"',
    `git remote add origin ${REMOTE_URL}`,
    "git push -u origin main",
  ]);
  const original = { ...fork.remote!, url: ORIGINAL_URL, isConnected: false };
  return pushAsTeammate({ ...fork, original }, "main", "Plant a rosebush", {
    path: "garden.txt",
    content: "One rosebush, left of the steps.",
  });
}

export const CHAPTERS: Chapter[] = [
  {
    slug: "first-moment",
    title: "The first moment",
    summary: "Start a history, choose what goes into it, and record it.",
    commands: ["git init", "git status", "git add", "git commit"],
    track: "main",
    createRepository: () => createRepository(),
    steps: [
      {
        story:
          "Above you is a history that hasn't started. The strands drift because nothing ties them together. Git only remembers a folder once you ask it to.",
        task: "Ask Git to start watching this folder.",
        getSolution: () => ["git init"],
        isComplete: ({ repository }) => repository.isInitialized,
        outcome:
          "Git made a hidden `.git` folder, and your whole history will live in there. The timeline is still loose because no moment has been recorded.",
      },
      {
        story: "A history needs something to be about. Let's put one sentence in a file.",
        task: "Create `story.txt` with a line of text in it.",
        getSolution: () => ['echo "The lamp is lit." > story.txt'],
        isComplete: ({ repository }) => "story.txt" in repository.workingTree,
        outcome:
          "The file is on your disk, but the timeline didn't move. Saving a file and recording it in Git are two separate things.",
      },
      {
        story: "When you're not sure what Git sees, ask. This command never changes anything.",
        task: "Check the status.",
        getSolution: () => ["git status"],
        isComplete: ({ lastCommand }) => lastCommand === "git status",
        outcome:
          "Git calls `story.txt` untracked: it notices the file but isn't recording it yet.",
      },
      {
        story:
          "You decide what goes into the next moment. That waiting area is called the staging area, and `git add` puts things in it.",
        task: "Stage `story.txt`.",
        getSolution: () => ["git add story.txt"],
        isComplete: ({ repository }) => "story.txt" in repository.index,
        outcome: "It's staged. Think of it as standing in frame, before the photo is taken.",
      },
      {
        story:
          "Now take the photo. A commit is a snapshot of your project with a message that says why it exists.",
        task: "Commit it with a message.",
        getSolution: () => ['git commit -m "Light the lamp"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") >= 1,
        outcome:
          "There it is: the strands pulled together into a knot. The code under it is the commit's hash, its unique name. `main` is the branch you're on, and `HEAD` means you are here.",
      },
      {
        story:
          "Change, stage, commit. That loop is most of what you'll ever do in Git, so do it once more.",
        task: "Change `story.txt`, stage it, and commit it.",
        getSolution: () => [
          'echo "The lamp is lit. Someone knocks." > story.txt',
          "git add story.txt",
          'git commit -m "Hear a knock"',
        ],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") >= 2,
        outcome:
          "The new commit remembers its parent, the one before it. Those links are the timeline. `main` and `HEAD` moved forward on their own.",
      },
    ],
    lessons: [
      { command: "git init", meaning: "Start a history in this folder" },
      { command: "git status", meaning: "See what changed and what is staged" },
      { command: "git add <file>", meaning: "Put a change in the next commit" },
      { command: 'git commit -m "why"', meaning: "Record what is staged" },
    ],
  },
  {
    slug: "before-it-counts",
    title: "Before it counts",
    summary: "Check an edit, undo it, and keep private files out.",
    commands: ["git diff", "git restore", ".gitignore"],
    track: "main",
    createRepository: () => ({
      ...prepareRepository([
        'echo "The lamp is lit." > story.txt',
        'git commit -m "Light the lamp"',
        'echo "The lamp is lit. Someone knocks." > story.txt',
        'git commit -m "Hear a knock"',
        'echo "The lamp is lit. A bear knocks." > story.txt',
      ]),
      // This chapter is about choosing what to stage, so nothing may do it for you.
      stagesChangesAutomatically: false,
    }),
    steps: [
      {
        story:
          "You changed `story.txt` in a hurry and can't remember what you wrote. `git diff` puts the old and new version next to each other.",
        task: "Show what you changed.",
        getSolution: () => ["git diff"],
        isComplete: ({ lastCommand, lastCommandSucceeded }) =>
          lastCommandSucceeded && /^git diff\b/.test(lastCommand),
        outcome:
          "The line with `-` is how it was, and the line with `+` is how it is now. A bear? You must have been nervous.",
      },
      {
        story: "It was a better story without the bear. `git restore` brings back the last version Git knows.",
        task: "Throw away your edit to `story.txt`.",
        getSolution: () => ["git restore story.txt"],
        isComplete: ({ repository }) =>
          repository.workingTree["story.txt"] === getHeadTree(repository)["story.txt"],
        outcome:
          "The file is back to how you committed it. Be careful with this one: Git never recorded the bear, so nothing can bring it back.",
      },
      {
        story:
          "You write a better line. You also keep a private `diary.txt` in the same folder. More knocking, no time, so you stage everything at once.",
        task: "Stage every change with a dot instead of a file name.",
        prepare: (repository) =>
          writeFile(
            writeFile(repository, "story.txt", "The lamp is lit. Someone knocks twice."),
            "diary.txt",
            "I was too scared to open the door.",
          ),
        getSolution: () => ["git add ."],
        isComplete: ({ repository }) => "diary.txt" in repository.index,
        outcome:
          "Look at the list of staged files. Your diary is about to become part of the history.",
      },
      {
        story: "Nothing is recorded yet, so you can still take it out. `git restore` does that too, if you add `--staged`.",
        task: "Unstage `diary.txt`, but keep the file.",
        getSolution: () => ["git restore --staged diary.txt"],
        isComplete: ({ repository }) => !("diary.txt" in repository.index),
        outcome:
          "With `--staged`, only the staging area changes. The diary is still on your disk, every word of it.",
      },
      {
        story:
          "You'll be in a hurry again one day. A file called `.gitignore` lists everything Git should leave alone.",
        task: "Write `diary.txt` into a file called `.gitignore`.",
        getSolution: () => ['echo "diary.txt" > .gitignore'],
        isComplete: ({ repository }) => isIgnored(repository, "diary.txt"),
        outcome:
          "The diary vanished from the list of edits. This only works for files Git isn't tracking yet, so set it up early. Passwords and keys belong in there too.",
      },
      {
        story: "Now the quick way is safe.",
        task: "Stage everything again and commit it.",
        getSolution: () => ["git add .", 'git commit -m "Hear a second knock"'],
        isComplete: ({ repository }) => ".gitignore" in getHeadTree(repository),
        outcome:
          "Your story and the `.gitignore` file are in, and the diary stayed out. Everyone who gets a copy of this project will ignore the same files.",
      },
    ],
    lessons: [
      { command: "git diff", meaning: "See edits you haven't staged" },
      { command: "git diff --staged", meaning: "See what the next commit will contain" },
      { command: "git restore <file>", meaning: "Throw away an edit for good" },
      { command: "git restore --staged <file>", meaning: "Unstage a file and keep the edit" },
      { command: ".gitignore", meaning: "List the files Git should leave alone" },
    ],
  },
  {
    slug: "a-second-timeline",
    title: "A second timeline",
    summary: "Try an idea without touching the original.",
    commands: ["git branch", "git switch"],
    track: "main",
    createRepository: () =>
      prepareRepository(['git commit -m "Light the lamp"', 'git commit -m "Hear a knock"']),
    steps: [
      {
        story:
          "Someone is knocking. Do you open the door? In Git you don't have to choose yet. You can try one answer on a branch and keep `main` as it is.",
        task: "Create a branch called `open-door`.",
        getSolution: () => ["git branch open-door"],
        isComplete: ({ repository }) => "open-door" in repository.branches,
        outcome:
          "Look closely: no new line appeared. A branch is only a label that points at a commit, which is why creating one is instant.",
      },
      {
        story: "The label exists, but `HEAD` is still attached to `main`. You haven't moved.",
        task: "Step over to `open-door`.",
        getSolution: () => ["git switch open-door"],
        isComplete: ({ repository }) => isOnBranch(repository, "open-door"),
        outcome:
          "`HEAD` hopped to the other label. From now on, new commits move `open-door` and leave `main` alone.",
      },
      {
        story:
          "From here on we'll stage a small change for you before each commit, so you can focus on the timeline. In a real project you still need `git add`.",
        task: "Commit something on this branch.",
        getSolution: () => ['git commit -m "Open the door"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "open-door") >= 3,
        outcome:
          "The timeline split. `open-door` moved on with your commit while `main` stayed where it was.",
      },
      {
        story: "Now go back to before you opened the door.",
        task: "Switch back to `main`.",
        getSolution: () => ["git switch main"],
        isComplete: ({ repository }) => isOnBranch(repository, "main"),
        outcome:
          "Your files changed too: they are exactly as `main` last saw them. The other version isn't gone, you're just not standing in it.",
      },
      {
        story: "In this version of events, you stay quiet.",
        task: "Commit something on `main`.",
        getSolution: () => ['git commit -m "Pretend nobody is home"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") >= 3,
        outcome:
          "Two versions of the same evening now exist side by side. Git calls this diverged, and it's completely normal. Teams do it all day.",
      },
      {
        story: "Creating a branch and switching to it is so common that there's a shortcut.",
        task: "Create `call-for-help` and switch to it in one command.",
        getSolution: () => ["git switch -c call-for-help"],
        isComplete: ({ repository }) => isOnBranch(repository, "call-for-help"),
        outcome:
          "`-c` stands for create. In older tutorials you'll see `git checkout -b`, which does the same thing.",
      },
    ],
    lessons: [
      { command: "git branch <name>", meaning: "Put a new label on this commit" },
      { command: "git switch <name>", meaning: "Move to another branch" },
      { command: "git switch -c <name>", meaning: "Create a branch and move to it" },
    ],
  },
  {
    slug: "hold-that-thought",
    title: "Hold that thought",
    summary: "Put half-finished work aside and pick it up later.",
    commands: ["git stash", "git stash pop"],
    track: "main",
    createRepository: () =>
      prepareRepository([
        'echo "The door is brown." > door.txt',
        'git commit -m "Describe the door"',
        "git switch -c paint-door",
        'echo "The door is sanded." > door.txt',
        'git commit -m "Sand the door"',
        'echo "The door is half green." > door.txt',
      ]),
    steps: [
      {
        story:
          "You're halfway through painting the door when the bell rings. The answer has to go on `main`, but your brush is still wet.",
        task: "Try to switch to `main`.",
        getSolution: () => ["git switch main"],
        isComplete: ({ lastCommand, lastCommandSucceeded }) =>
          /^git (switch|checkout) main$/.test(lastCommand) && !lastCommandSucceeded,
        outcome:
          "Git refuses. `door.txt` is different on `main`, so switching would wipe out your half-painted version.",
      },
      {
        story:
          "It isn't worth a commit yet. Git has a shelf for moments like this, and it's called the stash.",
        task: "Put your unfinished work on the shelf.",
        getSolution: () => ["git stash"],
        isComplete: ({ repository }) => repository.stashes.length > 0,
        outcome:
          "Your files are back to the last commit, and the half-green door is on the shelf. The timeline didn't change, because a stash doesn't belong to any branch.",
      },
      {
        story: "Your hands are free. Go and see who it is.",
        task: "Switch to `main` and commit something there.",
        getSolution: () => ["git switch main", 'git commit -m "Answer the doorbell"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") >= 2,
        outcome: "Done, and no wet paint on `main`.",
      },
      {
        story: "Back to the door. Popping takes the newest thing off the shelf and puts it in your files.",
        task: "Switch to `paint-door` and pop the stash.",
        getSolution: () => ["git switch paint-door", "git stash pop"],
        isComplete: ({ repository }) =>
          isOnBranch(repository, "paint-door") &&
          repository.stashes.length === 0 &&
          repository.workingTree["door.txt"] !== getHeadTree(repository)["door.txt"],
        outcome:
          "Exactly as you left it, and the shelf is empty again. If you stash more than once, `git stash list` shows what's up there.",
      },
      {
        story: "This time nobody interrupts you.",
        task: "Finish `door.txt` and commit it.",
        getSolution: () => [
          'echo "The door is green." > door.txt',
          'git commit -m "Paint the door green"',
        ],
        isComplete: ({ repository }) => countCommitsOn(repository, "paint-door") >= 3,
        outcome:
          "Stashes are easy to forget, so use them for minutes, not weeks. For anything longer, commit it on a branch.",
      },
    ],
    lessons: [
      { command: "git stash", meaning: "Put unfinished work aside" },
      { command: "git stash list", meaning: "See what you have put aside" },
      { command: "git stash pop", meaning: "Take the newest one back" },
    ],
  },
  {
    slug: "timelines-meet",
    title: "Timelines meet",
    summary: "Bring the work from a branch back into main.",
    commands: ["git merge", "git branch -d"],
    track: "main",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        "git switch -c open-door",
        'git commit -m "Open the door"',
        'git commit -m "Meet a stranger"',
        "git switch main",
      ]),
    steps: [
      {
        story:
          "Opening the door turned out well, so it should become part of `main`. Merging always pulls the other branch into the one you're on, and you're on `main`.",
        task: "Merge `open-door` into `main`.",
        getSolution: () => ["git merge open-door"],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") >= 4,
        outcome:
          "No new commit was needed. Nothing had happened on `main` in the meantime, so Git just slid the label forward. That's called a fast-forward.",
      },
      {
        story: "It's rarely that simple. Let's have both sides move this time.",
        task: "Create a branch called `make-tea` and commit something on it.",
        getSolution: () => ["git switch -c make-tea", 'git commit -m "Put the kettle on"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "make-tea") >= 5,
        outcome: "`make-tea` has a commit that `main` doesn't know about.",
      },
      {
        story: "Meanwhile, life goes on in `main`.",
        task: "Switch to `main` and commit something there.",
        getSolution: () => ["git switch main", 'git commit -m "Ask for a name"'],
        isComplete: ({ repository }) =>
          isOnBranch(repository, "main") &&
          "make-tea" in repository.branches &&
          !isAncestor(
            repository.commits,
            repository.branches.main,
            repository.branches["make-tea"],
          ),
        outcome: "Now they've diverged. Sliding a label can't bring these two back together.",
      },
      {
        story: "Git needs a commit that belongs to both histories.",
        task: "Merge `make-tea` into `main`.",
        getSolution: () => ["git merge make-tea"],
        isComplete: ({ repository }) => (getHeadCommit(repository)?.parents.length ?? 0) > 1,
        outcome:
          "That knot is a merge commit, and it has two parents. Follow either line backwards and you'll find everything that really happened.",
      },
      {
        story: "The `make-tea` label has done its job. Tidy up so old branches don't pile up.",
        task: "Delete the `make-tea` branch.",
        getSolution: () => ["git branch -d make-tea"],
        isComplete: ({ repository }) => !("make-tea" in repository.branches),
        outcome:
          "Only the label disappeared. The commits are safe because `main` can still reach them. If it couldn't, `-d` would have refused.",
      },
    ],
    lessons: [
      { command: "git merge <branch>", meaning: "Bring that branch into the one you're on" },
      { command: "git branch -d <branch>", meaning: "Remove a label you no longer need" },
    ],
  },
  {
    slug: "two-versions-of-one-moment",
    title: "Two versions of one moment",
    summary: "Settle a merge conflict calmly.",
    commands: ["git merge", "git add", "git merge --abort"],
    track: "main",
    createRepository: () =>
      prepareRepository([
        'echo "The door is brown." > door.txt',
        'git commit -m "Describe the door"',
        "git switch -c paint-green",
        'echo "The door is green." > door.txt',
        'git commit -m "Paint it green"',
        "git switch main",
        'echo "The door is red." > door.txt',
        'git commit -m "Paint it red"',
      ]),
    steps: [
      {
        story:
          "On `main` the door is red. On `paint-green` it's green. Both branches changed the same line, and Git won't guess which one you meant.",
        task: "Merge `paint-green` and see what happens.",
        getSolution: () => ["git merge paint-green"],
        isComplete: ({ repository }) => repository.pendingOperation?.kind === "merge",
        outcome:
          "This is a conflict. Nothing broke and nothing is lost. Git paused halfway and is waiting for you to decide.",
      },
      {
        story: "Git wrote both versions into the file so you can compare them.",
        task: "Read `door.txt`.",
        getSolution: () => ["cat door.txt"],
        isComplete: ({ lastCommand }) => lastCommand === "cat door.txt",
        outcome:
          "Above `=======` is your version, `HEAD`. Below it is the one coming in from `paint-green`. The markers are plain text, and you're meant to replace all of it.",
      },
      {
        story:
          "You can keep one side, the other, or write something new. In an editor you'd delete the markers. Here, just write the line you want.",
        task: "Write your final version into `door.txt`.",
        getSolution: () => ['echo "The door is red with a green frame." > door.txt'],
        isComplete: ({ repository }) => !hasConflictMarkers(repository.workingTree["door.txt"]),
        outcome: "The file says what you mean again. Git still needs to hear that you're done.",
      },
      {
        story: "You already know the command that says this file is ready.",
        task: "Stage `door.txt`.",
        getSolution: () => ["git add door.txt"],
        isComplete: ({ repository }) => !hasConflictMarkers(repository.index["door.txt"]),
        outcome: "Staging a conflicted file marks it as resolved.",
      },
      {
        story: "One thing left: tie the two timelines together.",
        task: "Finish the merge with a commit.",
        getSolution: () => ["git commit"],
        isComplete: ({ repository }) =>
          repository.pendingOperation === null &&
          (getHeadCommit(repository)?.parents.length ?? 0) > 1,
        outcome:
          "Settled. If a conflict ever feels like too much, `git merge --abort` takes you back to the moment before the merge.",
      },
    ],
    lessons: [
      { command: "git status", meaning: "List the files that are in conflict" },
      { command: "git add <file>", meaning: "Mark a conflict as resolved" },
      { command: "git commit", meaning: "Finish the merge" },
      { command: "git merge --abort", meaning: "Go back to before the merge" },
    ],
  },
  {
    slug: "visit-the-past",
    title: "Visit the past",
    summary: "Stand in an old commit, and give one a name that stays.",
    commands: ["git switch --detach", "git tag"],
    track: "main",
    createRepository: () =>
      prepareRepository([
        'echo "The lamp is lit." > story.txt',
        'git commit -m "Light the lamp"',
        'echo "The lamp is lit. Someone knocks." > story.txt',
        'git commit -m "Hear a knock"',
        'echo "The lamp is lit. The door is open." > story.txt',
        'git commit -m "Open the door"',
        'echo "The lamp is lit. A stranger smiles." > story.txt',
        'git commit -m "Meet a stranger"',
      ]),
    steps: [
      {
        story:
          "You'd like to see the evening as it was before you opened the door. `HEAD~2` means two commits before the one you're on.",
        task: "Visit that commit with `git switch --detach`.",
        getSolution: () => ["git switch --detach HEAD~2"],
        isComplete: ({ repository }) =>
          repository.head.kind === "detached" &&
          getHeadCommit(repository)?.message === "Hear a knock",
        outcome:
          "`HEAD` left `main` and now sits on the commit itself. Git calls this a detached `HEAD`. It sounds alarming, but it only means you're not on a branch.",
      },
      {
        story: "Your files travelled back with you.",
        task: "Read `story.txt`.",
        getSolution: () => ["cat story.txt"],
        isComplete: ({ lastCommand }) => lastCommand === "cat story.txt",
        outcome: "Someone knocks, and that's where it ends. The door hasn't been opened yet.",
      },
      {
        story: "What if you had kept quiet? You're standing right there, so try it.",
        task: "Commit something from here.",
        getSolution: () => ['git commit -m "Stay quiet"'],
        isComplete: ({ repository }) =>
          repository.head.kind === "detached" &&
          "main" in repository.branches &&
          !isAncestor(
            repository.commits,
            repository.head.commitId,
            repository.branches.main,
          ),
        outcome:
          "The timeline split, but no branch label came along. Only `HEAD` holds this commit, so if you left now, it would fall into the void.",
      },
      {
        story: "A branch is all it takes to keep it.",
        task: "Create a branch called `what-if` here and switch to it.",
        getSolution: () => ["git switch -c what-if"],
        isComplete: ({ repository }) => isOnBranch(repository, "what-if"),
        outcome: "Now it's an ordinary branch, and you can come and go as you like.",
      },
      {
        story:
          "You'll want to find the night of the knock again. Counting back with `HEAD~2` stops working as soon as you commit, so give that moment a name.",
        task: "Go back to `main` and tag `HEAD~2` as `first-night`.",
        getSolution: () => ["git switch main", "git tag first-night HEAD~2"],
        isComplete: ({ repository }) =>
          repository.commits[repository.tags["first-night"]]?.message === "Hear a knock",
        outcome:
          "A branch moves with every commit, but a tag stays where you put it. Teams tag the versions they release, with names like `v1.0`.",
      },
    ],
    lessons: [
      { command: "git switch --detach <commit>", meaning: "Visit a commit without a branch" },
      { command: "git switch -c <name>", meaning: "Keep what you did there" },
      { command: "git switch <branch>", meaning: "Come back to a branch" },
      { command: "git tag <name> <commit>", meaning: "Name a commit for good" },
    ],
  },
  {
    slug: "into-the-void",
    title: "Into the void",
    summary: "Drop commits, then rescue them.",
    commands: ["git reset", "git reflog"],
    track: "rewriting",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        'git commit -m "Shout at the door"',
        'git commit -m "Regret shouting"',
      ]),
    steps: [
      {
        story:
          "The last two commits were a mistake. `HEAD~2` means two commits before where you are, and `git reset` moves your branch there.",
        task: "Move `main` back two commits with a hard reset.",
        getSolution: () => ["git reset --hard HEAD~2"],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") === 2,
        outcome:
          "Two commits fell into the void. They still exist, but no label leads to them any more, so `git log` won't show them.",
      },
      {
        story:
          "Now imagine you needed one of those. Git quietly keeps a diary of every place `HEAD` has been.",
        task: "Open that diary, the reflog.",
        getSolution: () => ["git reflog"],
        isComplete: ({ lastCommand }) => lastCommand === "git reflog",
        outcome:
          "Newest first. `HEAD@{0}` is now, and `HEAD@{1}` is where you were just before the reset.",
      },
      {
        story: "A reset can move a branch to any commit, including one in the void.",
        task: "Reset `main` to where it was before.",
        getSolution: () => ["git reset --hard HEAD@{1}"],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") === 4,
        outcome:
          "Everything came back. Git keeps unreachable commits for about 30 days by default. Work you never committed is different: `--hard` erases it for good.",
      },
      {
        story:
          "There's a gentler version. `--soft` moves the label but leaves your files and the staging area alone, which is handy for redoing the last commit.",
        task: "Undo only the last commit with a soft reset.",
        getSolution: () => ["git reset --soft HEAD~1"],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") === 3,
        outcome: "The commit is gone from `main`, but its change is still staged and ready.",
      },
      {
        story: "Record the same change again, with a better message this time.",
        task: "Commit it with a new message.",
        getSolution: () => ['git commit -m "Apologise through the letterbox"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "main") === 4,
        outcome:
          "The new commit took the old one's place, and the old one is in the void. Git never edits a commit. It makes a new one and moves the label.",
      },
    ],
    lessons: [
      { command: "git reset --soft HEAD~1", meaning: "Undo a commit, keep its change staged" },
      { command: "git reset --hard <commit>", meaning: "Move the branch and overwrite your files" },
      { command: "git reflog", meaning: "Find commits you thought you lost" },
    ],
  },
  {
    slug: "same-change-new-moment",
    title: "Same change, new moment",
    summary: "Move a branch so it starts from today.",
    commands: ["git rebase"],
    track: "rewriting",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        "git switch -c make-tea",
        'git commit -m "Fill the kettle"',
        'git commit -m "Find two cups"',
        "git switch main",
        'git commit -m "Hear a knock"',
        'git commit -m "Open the door"',
        "git switch make-tea",
      ]),
    steps: [
      {
        story:
          "You started `make-tea` before anyone knocked, and `main` has moved on since. A merge would work, but you'd like a straight story: first the guest, then the tea.",
        task: "Rebase `make-tea` onto `main`.",
        getSolution: () => ["git rebase main"],
        isComplete: ({ repository }) =>
          isAncestor(
            repository.commits,
            repository.branches.main,
            repository.branches["make-tea"],
          ),
        outcome:
          "Compare the hashes. Your commits weren't moved, they were copied: same change, new parent, new hash. The originals are in the void.",
      },
      {
        story: "`make-tea` now continues from the tip of `main`, so merging it will be easy.",
        task: "Switch to `main` and merge `make-tea`.",
        getSolution: () => ["git switch main", "git merge make-tea"],
        isComplete: ({ repository }) =>
          repository.branches.main === repository.branches["make-tea"],
        outcome:
          "A fast-forward, and a perfectly straight line. The one rule: don't rebase commits that other people already have. They'd be left holding the originals while you hold the copies.",
      },
    ],
    lessons: [
      { command: "git rebase <branch>", meaning: "Replay your commits on top of that branch" },
      { command: "git rebase --abort", meaning: "Call it off and go back" },
    ],
  },
  {
    slug: "borrow-one-undo-one",
    title: "Borrow one, undo one",
    summary: "Copy a single commit, or cancel one out.",
    commands: ["git cherry-pick", "git revert"],
    track: "rewriting",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        "git switch -c wild-ideas",
        'git commit -m "Paint the ceiling"',
        'git commit -m "Fix the doorbell"',
        'git commit -m "Adopt an owl"',
        "git switch main",
        'git commit -m "Hear a knock"',
      ]),
    steps: [
      {
        story:
          "`wild-ideas` is mostly chaos, but one commit on it is useful: the doorbell fix. To borrow it you need its hash.",
        task: "List the commits on `wild-ideas`.",
        getSolution: () => ["git log --oneline wild-ideas"],
        isComplete: ({ lastCommand, lastCommandSucceeded }) =>
          lastCommandSucceeded && /^git log\b.*\bwild-ideas\b/.test(lastCommand),
        outcome:
          "Each line starts with a hash. You can also tap a commit on the timeline to drop its hash into the terminal.",
      },
      {
        story: "Copy only that one, and leave the owl where it is.",
        task: "Cherry-pick “Fix the doorbell” onto `main`.",
        getSolution: (repository) => [
          `git cherry-pick ${findCommitId(repository, "Fix the doorbell")}`,
        ],
        isComplete: ({ repository }) =>
          getHeadCommit(repository)?.message === "Fix the doorbell" &&
          isOnBranch(repository, "main"),
        outcome:
          "`main` has its own copy with its own hash. The original is still on `wild-ideas`, untouched.",
      },
      {
        story:
          "Then you find out the doorbell plays opera. You could reset, but if others already have this commit, removing it would confuse everyone. Cancel it out instead.",
        task: "Revert the last commit.",
        getSolution: () => ["git revert HEAD"],
        isComplete: ({ repository }) =>
          getHeadCommit(repository)?.message.startsWith("Revert ") ?? false,
        outcome:
          "A revert adds a new commit that does the exact opposite. History only grows, so it's the safe way to undo something you've already shared.",
      },
    ],
    lessons: [
      { command: "git cherry-pick <commit>", meaning: "Copy one commit onto this branch" },
      { command: "git revert <commit>", meaning: "Add a commit that undoes another" },
    ],
  },
  {
    slug: "many-into-one",
    title: "Many into one",
    summary: "Tidy up your commits before anyone sees them.",
    commands: ["git rebase -i"],
    track: "rewriting",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        "git switch -c bake-a-cake",
        'git commit -m "Bake a cake"',
        'git commit -m "Forgot the sugar"',
        'git commit -m "And the eggs"',
      ]),
    steps: [
      {
        story:
          "The cake is good now, but your history shows every trip back to the shop. Before you share a branch, you can tidy it. `git rebase -i`, short for interactive, lists your commits and asks what to do with each one.",
        task: "Open the list for your last three commits: everything after `HEAD~3`.",
        getSolution: () => ["git rebase -i HEAD~3"],
        isComplete: ({ repository }) => repository.editor?.file === "git-rebase-todo",
        outcome:
          "Git opened a file in an editor and waits for you to save it. The oldest commit is at the top, the other way round from `git log`. Nothing has changed yet.",
      },
      {
        story:
          "The word in front of a commit decides its fate. `pick` keeps it. `squash` folds it into the commit above, and Git then asks for one message for the result.",
        task: "Change `pick` to `squash` for the sugar and the eggs, and save. Then write one message and save that too.",
        getSolution: (repository) =>
          typeInteractiveRebase(
            repository,
            "git rebase -i HEAD~3",
            { "Forgot the sugar": "squash", "And the eggs": "squash" },
            "Bake a proper cake",
          ),
        isComplete: ({ repository }) =>
          repository.editor === null &&
          countCommitsOn(repository, "bake-a-cake") === 2 &&
          Object.keys(getHeadTree(repository)).length === 4,
        outcome:
          "One commit, with all the work of three. The old ones are in the void, so the reflog can still bring them back if you change your mind.",
      },
      {
        story:
          "You worked on, a little too fast. One message has a typo, and you invited a bear. The list has words for that as well: `reword` lets you change a message, and `drop` removes a commit.",
        task: "List your last two commits. Reword the first and drop the bear.",
        prepare: (repository) =>
          ['git commit -m "Lay the tabel"', 'git commit -m "Invite the bear"'].reduce(
            (current, command) => runCommand(current, command).repository,
            repository,
          ),
        getSolution: (repository) =>
          typeInteractiveRebase(
            repository,
            "git rebase -i HEAD~2",
            { "Lay the tabel": "reword", "Invite the bear": "drop" },
            "Lay the table",
          ),
        isComplete: ({ repository }) =>
          repository.editor === null &&
          countCommitsOn(repository, "bake-a-cake") === 3 &&
          !["Lay the tabel", "Invite the bear"].includes(getHeadCommit(repository)?.message ?? ""),
        outcome:
          "Now it looks as if you got it right the first time. The rule for every rebase holds here too: only tidy commits that nobody else has yet.",
      },
    ],
    lessons: [
      { command: "git rebase -i HEAD~3", meaning: "List your last three commits and edit them" },
      { command: "squash", meaning: "Fold a commit into the one above, and write a new message" },
      { command: "fixup", meaning: "The same, but keep the message of the one above" },
      { command: "reword", meaning: "Keep the commit, change its message" },
      { command: "drop", meaning: "Remove the commit" },
    ],
  },
  {
    slug: "a-copy-on-github",
    title: "A copy on GitHub",
    summary: "Share your history and stay in step with others.",
    commands: ["git remote", "git push", "git fetch", "git pull"],
    track: "main",
    createRepository: () =>
      prepareRepository(['git commit -m "Light the lamp"', 'git commit -m "Hear a knock"']),
    steps: [
      {
        story:
          "So far everything lives on your machine. GitHub holds another full copy that others can reach. A copy like that is called a remote, and the main one is usually named `origin`.",
        task: "Connect this repository to GitHub.",
        getSolution: () => [`git remote add origin ${REMOTE_URL}`],
        isComplete: ({ repository }) => repository.remote !== null,
        outcome:
          "A second timeline opened. It's empty, because connecting only saves the address.",
      },
      {
        story: "Commits never travel on their own. You send them.",
        task: "Push `main`, and remember `origin` as its home.",
        getSolution: () => ["git push -u origin main"],
        isComplete: ({ repository }) =>
          repository.remote?.branches.main === repository.branches.main &&
          repository.upstreamBranches.includes("main"),
        outcome:
          "The same commits, with the same hashes, now exist in both places. `origin/main` on your side is a note: this is where GitHub's `main` was when we last spoke.",
      },
      {
        story: "While you were reading, a teammate pushed a commit. GitHub has it and you don't.",
        task: "Ask GitHub what's new, without changing your own branch.",
        prepare: (repository) =>
          pushAsTeammate(repository, "main", "Sweep the porch", {
            path: "porch.txt",
            content: "Spotless.",
          }),
        getSolution: () => ["git fetch"],
        isComplete: ({ repository }) =>
          repository.remoteTracking["origin/main"] === repository.remote?.branches.main,
        outcome:
          "`origin/main` moved ahead and `main` didn't. Fetching is always safe: you get to look before you take.",
      },
      {
        story: "Looks good. Pulling is a fetch followed by a merge.",
        task: "Bring your `main` up to date.",
        getSolution: () => ["git pull"],
        isComplete: ({ repository }) =>
          repository.branches.main === repository.remote?.branches.main,
        outcome: "You're level again, and it was a simple fast-forward.",
      },
      {
        story:
          "Now the situation that scares everyone once. Your teammate pushes again, and at the same time you commit something of your own.",
        task: "Commit something, then try to push it.",
        prepare: (repository) =>
          pushAsTeammate(repository, "main", "Hang a wreath", {
            path: "wreath.txt",
            content: "Holly and pine.",
          }),
        getSolution: () => ['git commit -m "Open the door"', "git push"],
        isComplete: (context) =>
          wasPushRejected(context) &&
          !(context.repository.branches.main in (context.repository.remote?.commits ?? {})),
        outcome:
          "Rejected, and that's a good thing. GitHub has a commit you haven't seen, and accepting yours would have erased it.",
      },
      {
        story:
          "The two copies have diverged. You can merge, or replay your commit on top of theirs. For a small change like this one, replaying keeps the line straight.",
        task: "Pull with a rebase.",
        getSolution: () => ["git pull --rebase"],
        isComplete: ({ repository }) =>
          repository.remoteTracking["origin/main"] === repository.remote?.branches.main &&
          isAncestor(
            repository.commits,
            repository.remoteTracking["origin/main"],
            repository.branches.main,
          ),
        outcome: "Your commit now sits on top of your teammate's, with a new hash.",
      },
      {
        story: "Nothing would be erased any more.",
        task: "Push again.",
        getSolution: () => ["git push"],
        isComplete: ({ repository }) =>
          repository.branches.main === repository.remote?.branches.main,
        outcome:
          "Both copies agree. Joining a project that already exists? `git clone <url>` gives you a full copy with `origin` already connected.",
      },
    ],
    lessons: [
      { command: "git push -u origin <branch>", meaning: "Send a branch for the first time" },
      { command: "git push", meaning: "Send your new commits" },
      { command: "git fetch", meaning: "See what's new, change nothing" },
      { command: "git pull --rebase", meaning: "Take what's new, replay yours on top" },
    ],
  },
  {
    slug: "asking-to-join-main",
    title: "Asking to join main",
    summary: "Open a pull request and see it through.",
    commands: ["gh pr create", "gh pr merge"],
    track: "main",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        'git commit -m "Open the door"',
        `git remote add origin ${REMOTE_URL}`,
        "git push -u origin main",
      ]),
    steps: [
      {
        story:
          "On a team you rarely push straight to `main`. You propose a change, someone reads it, and then it joins. It starts with a branch.",
        task: "Create a branch called `welcome-mat` and commit to it.",
        getSolution: () => ["git switch -c welcome-mat", 'git commit -m "Add a welcome mat"'],
        isComplete: ({ repository }) => countCommitsOn(repository, "welcome-mat") >= 3,
        outcome: "This is on your machine only. GitHub doesn't know about it yet.",
      },
      {
        story: "Your teammates can only review what they can see.",
        task: "Push the branch to GitHub.",
        getSolution: () => ["git push -u origin welcome-mat"],
        isComplete: ({ repository }) => "welcome-mat" in (repository.remote?.branches ?? {}),
        outcome: "GitHub has your branch next to `main`, and `main` hasn't changed.",
      },
      {
        story:
          "A pull request says: please pull my branch into `main`. Most people click a button on github.com. GitHub's own command-line tool, `gh`, does the same.",
        task: "Open a pull request with a title.",
        getSolution: () => ['gh pr create --title "Add a welcome mat"'],
        isComplete: ({ repository }) => (repository.remote?.pullRequests.length ?? 0) > 0,
        outcome:
          "It's open. This is where people comment, tests run, and you push more commits if something needs fixing. They show up in the pull request automatically.",
      },
      {
        story: "A teammate read it and approved. Time to let it in.",
        task: "Merge the pull request, keeping your commits.",
        getSolution: () => ["gh pr merge --merge"],
        isComplete: ({ repository }) =>
          repository.remote?.pullRequests.some(({ state }) => state === "merged") ?? false,
        outcome:
          "GitHub tied your branch into its `main`. `--squash` would have folded your commits into a single one instead. Many teams prefer that.",
      },
      {
        story: "Check your own timeline: it knows nothing about this. The merge happened over there.",
        task: "Switch to `main` and pull.",
        getSolution: () => ["git switch main", "git pull"],
        isComplete: ({ repository }) =>
          isOnBranch(repository, "main") &&
          repository.branches.main === repository.remote?.branches.main,
        outcome: "Now both copies tell the same story.",
      },
      {
        story: "The branch has served its purpose.",
        task: "Delete your local `welcome-mat` branch.",
        getSolution: () => ["git branch -d welcome-mat"],
        isComplete: ({ repository }) => !("welcome-mat" in repository.branches),
        outcome:
          "That's the whole cycle: branch, commit, push, pull request, merge, pull, tidy up. Teams everywhere repeat it every day.",
      },
    ],
    lessons: [
      { command: "git push -u origin <branch>", meaning: "Put your branch on GitHub" },
      { command: 'gh pr create --title "…"', meaning: "Ask for it to join main" },
      { command: "gh pr merge --merge", meaning: "Let it in once it's approved" },
      { command: "git pull", meaning: "Bring the merged result home" },
    ],
  },
  {
    slug: "the-overwritten-main",
    title: "The overwritten main",
    summary: "Erase your team's work by accident, then bring it back.",
    commands: ["git push --force", "git push --force-with-lease"],
    track: "main",
    createRepository: () =>
      prepareRepository([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        'git commit -m "Sweep the porch"',
        'git commit -m "Hang a wreath"',
        `git remote add origin ${REMOTE_URL}`,
        "git push -u origin main",
        "git reset --hard HEAD~2",
        'git commit -m "Open the door"',
      ]),
    steps: [
      {
        story:
          "It's late. You moved `main` back two commits to try something, forgot about it, and made a new commit. Now GitHub refuses your push, and a stranger on the internet says `--force` always works.",
        task: "Make the mistake on purpose: push `main` with `--force`.",
        getSolution: () => ["git push --force"],
        isComplete: ({ repository }) =>
          repository.remote?.branches.main === repository.branches.main &&
          !hasCommitOn(repository, "main", "Hang a wreath"),
        outcome:
          "It worked, and that's the problem. `--force` makes GitHub match your copy, no matter what was there. The porch and the wreath, which your teammate made, are gone from GitHub.",
      },
      {
        story:
          "Breathe. Your machine had those commits a moment ago, and Git doesn't throw commits away that quickly. The reflog knows every place `HEAD` has been.",
        task: "Open the reflog.",
        getSolution: () => ["git reflog"],
        isComplete: ({ lastCommand }) => lastCommand === "git reflog",
        outcome:
          "Read it from the top. `HEAD@{0}` is your new commit and `HEAD@{1}` is the reset. `HEAD@{2}` is where `main` was before all this, with the wreath in place.",
      },
      {
        story: "A hard reset can take `main` to any commit, and that includes the ones in the void.",
        task: "Reset `main` to where it was before the accident.",
        getSolution: () => ["git reset --hard HEAD@{2}"],
        isComplete: ({ repository }) =>
          isOnBranch(repository, "main") && hasCommitOn(repository, "main", "Hang a wreath"),
        outcome:
          "Your teammate's commits are back on your machine. Now your own commit is the one in the void.",
      },
      {
        story:
          "Copy your commit back on top with `git cherry-pick`. After that GitHub has to be overwritten once more, this time to repair it. `--force-with-lease` is the careful way: it only goes ahead if GitHub is still as you last saw it.",
        task: "Cherry-pick “Open the door”, then push with `--force-with-lease`.",
        getSolution: (repository) => [
          `git cherry-pick ${findCommitId(repository, "Open the door")}`,
          "git push --force-with-lease",
        ],
        isComplete: ({ repository }) =>
          repository.remote?.branches.main === repository.branches.main &&
          hasCommitOn(repository, "main", "Hang a wreath") &&
          hasCommitOn(repository, "main", "Open the door"),
        outcome: "Everyone's work is on GitHub again, in one line. Your teammate never noticed.",
      },
      {
        story:
          "See what being careful buys you. You'd rather have the door closed after all, so you drop that commit. What you don't know is that a teammate has just pushed.",
        task: "Drop your last commit with a hard reset, then push with `--force-with-lease`.",
        prepare: (repository) =>
          pushAsTeammate(repository, "main", "Feed the cat", {
            path: "cat.txt",
            content: "Purring.",
          }),
        getSolution: () => ["git reset --hard HEAD~1", "git push --force-with-lease"],
        isComplete: (context) =>
          wasPushRejected(context) && context.lastCommand.includes("--force-with-lease"),
        outcome:
          "Rejected, because GitHub has moved since you last looked. A plain `--force` would have erased your teammate's commit without a word.",
      },
      {
        story:
          "The door is part of the shared history now, so erasing it is off the table. Take what's new, and cancel the door out with a new commit instead.",
        task: "Pull, revert “Open the door”, and push.",
        getSolution: () => ["git pull", "git revert HEAD~1", "git push"],
        isComplete: ({ repository }) =>
          repository.remote?.branches.main === repository.branches.main &&
          hasCommitOn(repository, "main", "Feed the cat") &&
          hasCommitOn(repository, "main", 'Revert "Open the door"'),
        outcome:
          "The door is closed, the cat is fed, and nobody lost anything. On a branch that others use, undo with `git revert` and keep force for branches that are yours alone.",
      },
    ],
    lessons: [
      { command: "git push --force", meaning: "Make GitHub match your copy, whatever was there" },
      {
        command: "git push --force-with-lease",
        meaning: "The same, unless someone pushed since you last looked",
      },
      { command: "git reset --hard HEAD@{2}", meaning: "Go back to where the reflog says you were" },
      { command: "git revert <commit>", meaning: "Undo something that others already have" },
    ],
  },
  {
    slug: "somebody-elses-house",
    title: "Somebody else's house",
    summary: "Improve a project that isn't yours, from your own fork.",
    commands: ["git remote add upstream", "git fetch upstream", "git pull upstream main"],
    track: "main",
    createRepository: createForkedRepository,
    steps: [
      {
        story:
          "A neighbor's project has a loose step, and you'd like to fix it. You can't push to their repository, so you pressed “Fork” on GitHub to get a copy of your own, and cloned that. Your fork is `origin`. The original has no name on your machine yet.",
        task: `Add the original as a remote called \`upstream\`. It's at \`${ORIGINAL_URL}\`.`,
        getSolution: () => [`git remote add upstream ${ORIGINAL_URL}`],
        isComplete: ({ repository }) => repository.original?.isConnected ?? false,
        outcome:
          "Two remotes, two roles: you write to `origin` and only read from `upstream`. If you ever mix them up, `git remote -v` lists both.",
      },
      {
        story:
          "Look at the two copies on GitHub. The neighbor planted a rosebush after you made your fork, and your fork didn't notice. A fork never updates by itself.",
        task: "Fetch what's new in the original.",
        getSolution: () => ["git fetch upstream"],
        isComplete: ({ repository }) =>
          repository.remoteTracking["upstream/main"] === repository.original?.branches.main,
        outcome:
          "The rosebush is on your machine, marked `upstream/main`. Your own `main` and your fork are still where they were.",
      },
      {
        story: "Before you start on something new, bring your side up to date. First your machine, then your fork.",
        task: "Merge `upstream/main` into `main`, then push.",
        getSolution: () => ["git merge upstream/main", "git push"],
        isComplete: ({ repository }) =>
          repository.branches.main === repository.original?.branches.main &&
          repository.remote?.branches.main === repository.branches.main,
        outcome:
          "All three are the same again. Next time, `git pull upstream main` does the fetch and the merge in one go.",
      },
      {
        story:
          "Now the loose step. Work on a branch, and keep `main` as a clean copy of the original. That way it can always catch up without a merge.",
        task: "Create the branch `fix-the-step`, commit to it, and push it to your fork.",
        getSolution: () => [
          "git switch -c fix-the-step",
          'git commit -m "Fix the loose step"',
          "git push -u origin fix-the-step",
        ],
        isComplete: ({ repository }) =>
          countCommitsOn(repository, "fix-the-step") > countCommitsOn(repository, "main") &&
          repository.remote?.branches["fix-the-step"] === repository.branches["fix-the-step"],
        outcome:
          "Your fork has the fix. The original has no idea, and it wouldn't have let you push there anyway.",
      },
      {
        story:
          "This is what pull requests were made for. From a fork, `gh` opens them in the original: please pull this branch from my copy into yours.",
        task: "Open a pull request with a title.",
        getSolution: () => ['gh pr create --title "Fix the loose step"'],
        isComplete: ({ repository }) => (repository.original?.pullRequests.length ?? 0) > 0,
        outcome:
          "It's in the neighbor's hands now. They can ask for changes, and every commit you push to the branch shows up there. Only they can merge it.",
      },
      {
        story:
          "The neighbor likes it and merged it. Your fix is part of the original, but your own `main` is behind again.",
        task: "Switch to `main`, pull it from `upstream`, and push it to your fork.",
        prepare: mergeAsOwner,
        getSolution: () => ["git switch main", "git pull upstream main", "git push"],
        isComplete: ({ repository }) =>
          isOnBranch(repository, "main") &&
          repository.branches.main === repository.original?.branches.main &&
          repository.remote?.branches.main === repository.branches.main,
        outcome:
          "Your work is in somebody else's house, and you never needed a key. Most open source projects take in changes this way.",
      },
    ],
    lessons: [
      { command: "git remote add upstream <url>", meaning: "Get to know the original" },
      { command: "git fetch upstream", meaning: "See what's new there" },
      { command: "git pull upstream main", meaning: "Bring your main up to date with it" },
      { command: "git push", meaning: "Pass that on to your fork" },
      { command: 'gh pr create --title "…"', meaning: "Offer your branch to the original" },
    ],
  },
];

export function findChapter(slug: string): Chapter | undefined {
  return CHAPTERS.find((chapter) => chapter.slug === slug);
}

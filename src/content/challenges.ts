// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { Repository } from "@/git/types";
import { findCommitId, prepareRepository, typeInteractiveRebase } from "./prepare-repository";
import type { Challenge } from "./types";

/** Here `git commit` records what you staged, and never makes something up. */
function prepareChallenge(commands: string[]): Repository {
  return { ...prepareRepository(commands), stagesChangesAutomatically: false };
}

/** From easy to hard. */
export const CHALLENGES: Challenge[] = [
  {
    slug: "the-lost-branch",
    title: "The lost branch",
    summary: "Someone deleted a branch. Bring it back.",
    brief:
      "`open-door` held two commits when it got deleted. The commits are still out there in the void. Give them their branch back, and stay on `main`.",
    hint: "A branch is only a name for a commit. `git branch` can put a name on any commit you can point at, even one in the void.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        "git switch -c open-door",
        'git commit -m "Open the door"',
        'git commit -m "Meet a stranger"',
        "git switch main",
        "git branch -D open-door",
      ]),
    getSolution: (repository) => [
      `git branch open-door ${findCommitId(repository, "Meet a stranger")}`,
    ],
  },
  {
    slug: "take-it-back",
    title: "Take it back",
    summary: "Undo a commit without erasing it.",
    brief:
      "Inviting the bear was a mistake, but everyone has already seen that commit, so it has to stay in the history. Undo what it did and keep everything after it.",
    hint: "`git revert` makes a new commit that does the opposite of an old one.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Invite the bear"',
        'git commit -m "Set the table"',
      ]),
    getSolution: () => ["git revert HEAD~1"],
  },
  {
    slug: "only-the-good-one",
    title: "Only the good one",
    summary: "Keep one commit from a branch and drop the rest.",
    brief:
      "Three ideas were tried on `experiments`, and only the doorbell was any good. End with the doorbell on `main` and no `experiments` branch.",
    hint: "`git cherry-pick` copies a single commit onto the branch you're on. Git won't delete an unmerged branch with `-d`, but a capital letter insists.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        "git switch -c experiments",
        'git commit -m "Remove the roof"',
        'git commit -m "Add a doorbell"',
        'git commit -m "Dig a moat"',
        "git switch main",
      ]),
    getSolution: (repository) => [
      `git cherry-pick ${findCommitId(repository, "Add a doorbell")}`,
      "git branch -D experiments",
    ],
  },
  {
    slug: "on-the-wrong-branch",
    title: "On the wrong branch",
    summary: "Move two commits off main.",
    brief:
      "You meant to start a branch called `open-door`, forgot, and made its two commits on `main`. Put them where they belong, with `main` back at the knock. You end on `main`.",
    hint: "Give the commits a second name first. After that, moving `main` back can't lose them.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        'git commit -m "Open the door"',
        'git commit -m "Meet a stranger"',
      ]),
    getSolution: () => ["git branch open-door", "git reset --hard HEAD~2"],
  },
  {
    slug: "three-into-one",
    title: "Three into one",
    summary: "Turn a messy trail into a single commit.",
    brief:
      "One letter took three commits. Keep all the work, but make it look like you got it right the first time. The message is up to you.",
    hint: "`git reset --soft` moves the branch back and leaves all the work staged, ready for a fresh commit. `git rebase -i` gets there in one command, with `fixup`.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Write a letter"',
        'git commit -m "Fix a typo"',
        'git commit -m "Fix another typo"',
      ]),
    getSolution: (repository) =>
      typeInteractiveRebase(repository, "git rebase -i HEAD~3", {
        "Fix a typo": "fixup",
        "Fix another typo": "fixup",
      }),
  },
  {
    slug: "a-straight-line",
    title: "A straight line",
    summary: "Untangle a fork without a merge commit.",
    brief:
      "`open-door` and `main` went separate ways. End with one straight line that has the work from `open-door` last, both branches at its end, and you on `main`.",
    hint: "Replay `open-door` on top of `main` first. Then `main` only has to catch up, and that takes no merge commit.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Hear a knock"',
        "git switch -c open-door",
        'git commit -m "Open the door"',
        'git commit -m "Meet a stranger"',
        "git switch main",
        'git commit -m "Stay very quiet"',
        "git switch open-door",
      ]),
    getSolution: () => ["git rebase main", "git switch main", "git merge open-door"],
  },
  {
    slug: "one-door-two-colors",
    title: "One door, two colors",
    summary: "Merge through a conflict.",
    brief:
      "`main` painted the door red and `paint-green` painted it green. Merge `paint-green` into `main`, and settle on a third color: `door.txt` should say `Blue` and nothing else.",
    hint: 'The merge stops halfway. Write the file with `echo "Blue" > door.txt`, stage it, and commit to finish the merge.',
    createRepository: () =>
      prepareChallenge([
        'echo "Brown" > door.txt',
        'git commit -m "Hang the door"',
        "git switch -c paint-green",
        'echo "Green" > door.txt',
        'git commit -m "Paint it green"',
        "git switch main",
        'echo "Red" > door.txt',
        'git commit -m "Paint it red"',
      ]),
    getSolution: () => [
      "git merge paint-green",
      'echo "Blue" > door.txt',
      'git commit -am "Settle on blue"',
    ],
  },
  {
    slug: "cut-out-the-middle",
    title: "Cut out the middle",
    summary: "Remove a commit that has others on top of it.",
    brief:
      "Nobody has seen these commits yet, so the bear can disappear without a trace. Drop the commit that invites it, and keep the two that came after.",
    hint: "You can go back to before the bear and copy over what you want to keep with `git cherry-pick`. Or let `git rebase -i` list the commits, and `drop` one.",
    createRepository: () =>
      prepareChallenge([
        'git commit -m "Light the lamp"',
        'git commit -m "Invite the bear"',
        'git commit -m "Set the table"',
        'git commit -m "Pour the tea"',
      ]),
    getSolution: (repository) =>
      typeInteractiveRebase(repository, "git rebase -i HEAD~3", { "Invite the bear": "drop" }),
  },
];

export function findChallenge(slug: string): Challenge | undefined {
  return CHALLENGES.find((challenge) => challenge.slug === slug);
}

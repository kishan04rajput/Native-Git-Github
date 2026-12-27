// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { createRepository } from "@/git/repository";
import { runCommand } from "@/git/run-command";
import type { Repository } from "@/git/types";

export interface SandboxScenario {
  name: string;
  commands: string[];
}

export const SANDBOX_SCENARIOS: SandboxScenario[] = [
  {
    name: "Two timelines",
    commands: [
      'git commit -m "Light the lamp"',
      'git commit -m "Hear a knock"',
      "git switch -c open-door",
      'git commit -m "Open the door"',
      'git commit -m "Meet a stranger"',
      "git switch main",
      'git commit -m "Stay very quiet"',
    ],
  },
  { name: "Blank", commands: [] },
  {
    name: "Conflict ahead",
    commands: [
      'echo "The door is brown." > door.txt',
      'git commit -m "Describe the door"',
      "git switch -c paint-green",
      'echo "The door is green." > door.txt',
      'git commit -m "Paint it green"',
      "git switch main",
      'echo "The door is red." > door.txt',
      'git commit -m "Paint it red"',
    ],
  },
  {
    name: "With GitHub",
    commands: [
      'git commit -m "Light the lamp"',
      'git commit -m "Hear a knock"',
      "git remote add origin https://github.com/you/gitTimeline.git",
      "git push -u origin main",
      "git switch -c open-door",
      'git commit -m "Open the door"',
    ],
  },
];

export function createScenarioRepository({ commands }: SandboxScenario): Repository {
  return commands.reduce(
    (repository, command) => runCommand(repository, command).repository,
    createRepository({ isInitialized: true, stagesChangesAutomatically: true }),
  );
}

export const COMMAND_REFERENCE: { heading: string; commands: [command: string, meaning: string][] }[] =
  [
    {
      heading: "Record",
      commands: [
        ['git commit -m "message"', "Record a moment"],
        ["git commit --amend", "Replace the last commit"],
        ["git status", "See what changed"],
        ["git log --oneline", "List the history"],
        ["git tag v1", "Name a commit for good"],
      ],
    },
    {
      heading: "Edit",
      commands: [
        ['echo "Hello" > story.txt', "Write a file"],
        ["git diff", "See edits that aren't staged"],
        ["git restore .", "Throw away edits that aren't staged"],
        ["git stash", "Put unfinished work aside"],
        ["git stash pop", "Take it back"],
      ],
    },
    {
      heading: "Branch",
      commands: [
        ["git switch -c idea", "Create a branch and move to it"],
        ["git switch main", "Move to a branch"],
        ["git merge idea", "Bring a branch into this one"],
        ["git merge --no-ff idea", "Merge, always with a merge commit"],
        ["git branch -d idea", "Delete a merged branch"],
        ["git switch --detach HEAD~1", "Visit an older commit"],
      ],
    },
    {
      heading: "Rewrite",
      commands: [
        ["git rebase main", "Replay this branch on main"],
        ["git rebase -i HEAD~2", "Squash, reword or drop commits"],
        ["git cherry-pick", "Copy one commit here"],
        ["git revert HEAD", "Undo with a new commit"],
        ["git reset --hard HEAD~1", "Drop the last commit"],
        ["git reflog", "See everywhere HEAD has been"],
      ],
    },
    {
      heading: "Share",
      commands: [
        ["git push", "Send commits to GitHub"],
        ["git fetch", "See what's new on GitHub"],
        ["git pull --rebase", "Take what's new, replay yours"],
        ['gh pr create --title "Idea"', "Open a pull request"],
        ["gh pr merge --squash", "Merge it as one commit"],
      ],
    },
  ];

// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { Challenge } from "@/content/types";
import { runCommand } from "@/git/run-command";
import type { Repository } from "@/git/types";
import { describeDifferences } from "./compare-repositories";
import { createSession, submitCommand, type TerminalSession } from "./terminal-session";

export interface ChallengeSession {
  terminal: TerminalSession;
  /** Counts only commands that change something. Looking around and saving an editor are free. */
  changeCount: number;
  /** How many commands it took, once the goal is reached. */
  solvedIn: number | null;
  /** True when the site types the answer, which doesn't count as solving it. */
  isAnswerShown: boolean;
}

export type ChallengeAction =
  | { type: "submit"; input: string }
  | { type: "restart" }
  | { type: "show-answer" };

export function startChallenge(challenge: Challenge): ChallengeSession {
  return {
    terminal: createSession(challenge.createRepository()),
    changeCount: 0,
    solvedIn: null,
    isAnswerShown: false,
  };
}

export function updateChallenge(
  challenge: Challenge,
  session: ChallengeSession,
  action: ChallengeAction,
): ChallengeSession {
  switch (action.type) {
    case "restart":
      return startChallenge(challenge);
    case "show-answer":
      return { ...startChallenge(challenge), isAnswerShown: true };
    case "submit": {
      const terminal = submitCommand(session.terminal, action.input);
      if (terminal.repository === session.terminal.repository) return { ...session, terminal };
      const changeCount = session.changeCount + (session.terminal.repository.editor ? 0 : 1);
      const isSolved = describeDifferences(terminal.repository, createGoal(challenge)).length === 0;
      return {
        ...session,
        terminal,
        changeCount,
        solvedIn: session.solvedIn ?? (isSolved ? changeCount : null),
      };
    }
  }
}

/** The goal comes from the answer itself, so the two can't drift apart. */
export function createGoal(challenge: Challenge): Repository {
  const repository = challenge.createRepository();
  return challenge
    .getSolution(repository)
    .reduce((current, command) => runCommand(current, command).repository, repository);
}

export function countShortestAnswer(challenge: Challenge): number {
  const start = startChallenge(challenge);
  return challenge
    .getSolution(start.terminal.repository)
    .reduce((session, input) => updateChallenge(challenge, session, { type: "submit", input }), start)
    .changeCount;
}

export function describeCommandCount(count: number): string {
  return count === 1 ? "1 command" : `${count} commands`;
}

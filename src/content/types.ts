// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { OutputLine, Repository } from "@/git/types";

/** What a step can look at to decide whether its task is done. */
export interface StepContext {
  repository: Repository;
  lastCommand: string;
  lastCommandSucceeded: boolean;
  entries: { output: OutputLine[] }[];
}

/** Text fields may contain `inline code` in backticks. */
export interface Step {
  story: string;
  task: string;
  /** Commands that solve the task. "Type it for me" runs them in order. */
  getSolution: (repository: Repository) => string[];
  isComplete: (context: StepContext) => boolean;
  outcome: string;
  /** Something that happens in the world right before this step starts. */
  prepare?: (repository: Repository) => Repository;
}

export interface Chapter {
  slug: string;
  title: string;
  summary: string;
  commands: string[];
  /** The chapter map draws "rewriting" as a side branch that can be skipped. */
  track: "main" | "rewriting";
  createRepository: () => Repository;
  steps: Step[];
  lessons: { command: string; meaning: string }[];
}

export interface Challenge {
  slug: string;
  title: string;
  summary: string;
  /** Says where to end up, never how. May contain `inline code` in backticks. */
  brief: string;
  hint: string;
  createRepository: () => Repository;
  /** The shortest answer we know. Running it also produces the goal. */
  getSolution: (repository: Repository) => string[];
}

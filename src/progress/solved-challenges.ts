// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { useMemo, useSyncExternalStore } from "react";
import { createStoredText } from "./stored-text";

const EMPTY_RESULTS = "{}";
const storedResults = createStoredText("gitTimeline.solved-challenges", EMPTY_RESULTS);

/** The fewest commands each challenge was solved with, by slug. */
type BestResults = ReadonlyMap<string, number>;

function parseResults(storedValue: string): BestResults {
  try {
    const results: unknown = JSON.parse(storedValue);
    return new Map(
      Object.entries(results ?? {}).filter(([, commandCount]) => typeof commandCount === "number"),
    );
  } catch {
    return new Map();
  }
}

export function saveChallengeResult(slug: string, commandCount: number): void {
  const results = parseResults(storedResults.read());
  if ((results.get(slug) ?? Infinity) <= commandCount) return;
  storedResults.write(JSON.stringify(Object.fromEntries([...results, [slug, commandCount]])));
}

export function useBestResults(): BestResults {
  const storedValue = useSyncExternalStore(
    storedResults.subscribe,
    storedResults.read,
    () => EMPTY_RESULTS,
  );
  return useMemo(() => parseResults(storedValue), [storedValue]);
}

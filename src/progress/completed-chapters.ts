// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { useMemo, useSyncExternalStore } from "react";
import { createStoredText } from "./stored-text";

const EMPTY_LIST = "[]";
const storedSlugs = createStoredText("gitTimeline.completed-chapters", EMPTY_LIST);

function parseSlugs(storedValue: string): string[] {
  try {
    const slugs: unknown = JSON.parse(storedValue);
    return Array.isArray(slugs) ? slugs.filter((slug) => typeof slug === "string") : [];
  } catch {
    return [];
  }
}

export function markChapterCompleted(slug: string): void {
  const slugs = parseSlugs(storedSlugs.read());
  if (slugs.includes(slug)) return;
  storedSlugs.write(JSON.stringify([...slugs, slug]));
}

export function useCompletedChapters(): string[] {
  const storedValue = useSyncExternalStore(
    storedSlugs.subscribe,
    storedSlugs.read,
    () => EMPTY_LIST,
  );
  return useMemo(() => parseSlugs(storedValue), [storedValue]);
}

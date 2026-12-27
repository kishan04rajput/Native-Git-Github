// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { useEffect, useMemo, useState } from "react";
import type { Repository } from "@/git/types";
import { previewCommand, type CommandPreview } from "./command-preview";

const PREVIEW_DELAY = 250;

/** Waits a moment before the first preview, then follows every key press. */
export function useCommandPreview(repository: Repository, input: string): CommandPreview | null {
  const preview = useMemo(() => previewCommand(repository, input), [repository, input]);
  const [isShown, setIsShown] = useState(false);
  const hasPreview = preview !== null;

  useEffect(() => {
    const timer = setTimeout(() => setIsShown(hasPreview), hasPreview ? PREVIEW_DELAY : 0);
    return () => clearTimeout(timer);
  }, [hasPreview]);

  return isShown ? preview : null;
}

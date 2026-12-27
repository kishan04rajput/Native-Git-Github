// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { Repository } from "./types";

/** Tracked files are never ignored, exactly like in real Git. */
export function isIgnored(repository: Repository, path: string): boolean {
  if (path in repository.index) return false;
  const lines = (repository.workingTree[".gitignore"] ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  // Git never looks into an ignored folder, so the folders decide before the file does.
  const folders = [...path.matchAll(/\//g)].map(({ index }) => path.slice(0, index + 1));
  return [...folders, path].some((place) => {
    // The last line that matches decides, and a leading ! takes a place back in.
    const lastMatch = lines.findLast((line) =>
      new RegExp(`${toPathExpression(line.replace(/^!/, "")).source}$`).test(place),
    );
    return lastMatch !== undefined && !lastMatch.startsWith("!");
  });
}

export function toPathExpression(pattern: string): RegExp {
  const isFolder = pattern.endsWith("/");
  const name = pattern.replace(/^\/|\/$/g, "");
  // A slash anywhere but at the end ties the pattern to the project's top folder.
  const isAnchored = pattern.replace(/\/$/, "").includes("/");
  const expression = name
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\?/g, "[^/]")
    .replace(
      /\*\*\/|\/\*\*$|\*+/g,
      (stars) => ({ "**/": "(.*/)?", "/**": "/.*" })[stars] ?? "[^/]*",
    );
  // Every match ends with a name, so notes/* is what lies in the folder, not the folder itself.
  const end = `(?<=[^/])${isFolder ? "/" : "(/|$)"}`;
  return new RegExp(`${isAnchored ? "^" : "(^|/)"}${expression}${end}`);
}

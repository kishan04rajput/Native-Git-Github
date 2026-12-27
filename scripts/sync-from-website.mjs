// Copies the code that the app shares with the website: the simulated Git, all texts and the
// layout of the timeline. Run it with `npm run sync` after a change in the website.
//
// The website is expected next to this folder. Another place: npm run sync -- ../somewhere-else

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appFolder = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const websiteFolder = resolve(appFolder, process.argv[2] ?? "../Git-Github");

const NOTICE = "// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.\n";

const listFiles = (folder) =>
  readdirSync(join(websiteFolder, "src", folder)).map((name) => `${folder}/${name}`);

/** These use the browser, so the app has its own versions in src/hooks and src/progress. */
const WEBSITE_ONLY = [
  "session/use-typist.ts",
  "timeline/timeline-animator.ts",
  "timeline/timeline.tsx",
  "progress/stored-text.ts",
];

/** Phrases that only make sense in a browser. */
const APP_WORDING = [
  ["content/chapters.ts", "You can also click a commit", "You can also tap a commit"],
  ["git/history-commands.ts", "Click a commit on the timeline", "Tap a commit on the timeline"],
  ["git/history-commands.ts", "The timeline on this page is", "The timeline on this screen is"],
];

if (!existsSync(join(websiteFolder, "src/git"))) {
  console.error(`[sync-from-website] There is no website in ${websiteFolder}.`);
  process.exit(1);
}

const sharedFiles = ["git", "content", "session", "timeline", "progress"]
  .flatMap(listFiles)
  .filter((file) => !WEBSITE_ONLY.includes(file));

const copies = sharedFiles.map((file) => {
  const original = readFileSync(join(websiteFolder, "src", file), "utf8");
  const text = APP_WORDING.filter(([wordingFile]) => wordingFile === file).reduce(
    (current, [, websitePhrase, appPhrase]) => {
      if (!current.includes(websitePhrase)) {
        console.error(
          `[sync-from-website] "${websitePhrase}" is no longer in src/${file}. Update APP_WORDING in this script. Nothing was copied.`,
        );
        process.exit(1);
      }
      return current.replace(websitePhrase, appPhrase);
    },
    original.replace(/^"use client";\n+/, ""),
  );
  return { file, text: NOTICE + text };
});

// A file that is gone from the website has to go here too.
const isCopy = (path) => readFileSync(path, "utf8").startsWith(NOTICE);
for (const folder of ["git", "content", "session", "timeline", "progress"]) {
  const appSubfolder = join(appFolder, "src", folder);
  mkdirSync(appSubfolder, { recursive: true });
  for (const name of readdirSync(appSubfolder)) {
    const path = join(appSubfolder, name);
    if (!sharedFiles.includes(`${folder}/${name}`) && isCopy(path)) rmSync(path);
  }
}

for (const { file, text } of copies) writeFileSync(join(appFolder, "src", file), text);
console.log(`[sync-from-website] Copied ${copies.length} files from ${websiteFolder}.`);

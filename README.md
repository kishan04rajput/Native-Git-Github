# gitTimeline

Learn Git by splitting time. You type real Git commands on your phone, and a glowing timeline shows what they do. Works offline and collects nothing.

- **Chapters:** 15 short stories, from the first commit to forks and pull requests
- **Challenges:** 8 timelines to match with a goal, in as few commands as you can
- **Sandbox:** no tasks, a rewind slider, and a teammate who pushes when you ask

The website is at [gittimeline.netlify.app](https://gittimeline.netlify.app), and its code is in [Git-Github](https://github.com/kishan04rajput/Git-Github).

## Run it

You need Node 22, plus Android Studio for Android or Xcode for iPhone.

```bash
npm install
npm run android
npm run ios
```

## How it works

| Folder | What it does |
|---|---|
| `src/git`, `src/content`, `src/session` | The simulated Git, the chapters and challenges, and what happens after each command |
| `src/timeline` | Lays out the history and draws it with Skia, on the UI thread |
| `src/components`, `src/hooks` | The terminal, the timeline and the other parts of the screens |
| `src/app` | The screens, with Expo Router |

The simulated Git and all texts are shared with the website. To change them, edit the website's files, then copy them with both repositories next to each other:

```bash
npm run sync
```

Copied files say so in their first line.

## Built with

Expo, React Native, TypeScript, React Native Skia, Reanimated and Gesture Handler.

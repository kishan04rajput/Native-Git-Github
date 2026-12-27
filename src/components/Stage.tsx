import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { PullRequest, Repository } from "@/git/types";
import { COLORS, SPACE, TOUCH_SIZE } from "@/theme";
import {
  createGoalView,
  createLocalView,
  createRemoteView,
  type GraphView,
} from "@/timeline/graph-view";
import { createPreviewView } from "@/timeline/preview-view";
import { AppText } from "./AppText";
import { ChangesTray } from "./ChangesTray";
import { Timeline } from "./Timeline";

type StageProps = {
  repository: Repository;
  /** The repository after the command in the prompt, drawn as ghosts. */
  previewedRepository?: Repository;
  /** What a challenge asks for. Takes the place of GitHub's copy. */
  goal?: Repository;
  onSelectCommit: (commitId: string) => void;
};

/** One copy of the history. */
type Pane = {
  key: "local" | "goal" | "original" | "remote";
  title: string;
  /** Names the timeline for people who can't see it. */
  name: string;
  view: GraphView;
  /** Changes whenever this copy does. */
  source: object;
  pullRequests: PullRequest[];
};

/** Below this height two timelines on top of each other are too small to read. */
const MIN_HEIGHT_FOR_TWO = 340;

const withPreview = (view: GraphView, nextView: GraphView | null | undefined) =>
  nextView ? createPreviewView(view, nextView) : view;

/** Your timeline, joined by a goal, or by GitHub's copy as soon as a remote is connected. */
export function Stage({ repository, previewedRepository, goal, onSelectCommit }: StageProps) {
  const [height, setHeight] = useState(0);
  const panes = useMemo(
    () => createPanes(repository, previewedRepository, goal),
    [repository, previewedRepository, goal],
  );
  const [localPane, ...upperPanes] = panes;
  const [shown, setShown] = useState({
    /** The copy on screen where there is only room for one. */
    key: "local" as Pane["key"],
    /** The upper copy on screen where there is room for two. */
    upperKey: upperPanes[0]?.key,
    sources: panes.map(({ source }) => source),
  });
  // Shows the copy that changed last. A push changes yours too, but GitHub's is the news.
  if (panes.length !== shown.sources.length || panes.some(({ source }, i) => source !== shown.sources[i])) {
    const changedPanes = panes.filter(({ source }) => !shown.sources.includes(source));
    const changedUpperPane = changedPanes.findLast(({ key }) => key !== "local");
    setShown({
      key: changedUpperPane?.key ?? (changedPanes.length > 0 ? "local" : shown.key),
      upperKey: changedUpperPane?.key ?? shown.upperKey ?? upperPanes[0]?.key,
      sources: panes.map(({ source }) => source),
    });
  }

  const isStacked = upperPanes.length > 0 && height >= MIN_HEIGHT_FOR_TWO;
  const upperPane = upperPanes.find(({ key }) => key === shown.upperKey) ?? upperPanes[0];
  const singlePane = panes.find(({ key }) => key === shown.key) ?? localPane;

  const renderPane = (pane: Pane, choices: Pane[], onChoose: (key: Pane["key"]) => void) => (
    <View key={pane.key} style={styles.pane}>
      <Timeline
        view={pane.view}
        name={pane.name}
        onSelectCommit={pane.key === "goal" ? undefined : onSelectCommit}
        style={styles.timeline}
      />
      {pane.key === "local" && <ChangesTray repository={repository} />}
      {upperPanes.length > 0 && (
        <View style={styles.heading} pointerEvents="box-none">
          <View style={styles.choices} pointerEvents={choices.length > 1 ? "auto" : "none"}>
            {choices.map(({ key, title }) => (
              <Choice
                key={key}
                title={title}
                isShown={key === pane.key}
                onChoose={choices.length > 1 ? () => onChoose(key) : undefined}
              />
            ))}
          </View>
          <PullRequests pullRequests={pane.pullRequests} hidesTitles={choices.length > 1} />
        </View>
      )}
    </View>
  );

  return (
    <View
      style={styles.stage}
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
    >
      {height > 0 &&
        (isStacked ? (
          <>
            <View style={styles.upper}>
              {renderPane(upperPane, upperPanes, (upperKey) => setShown({ ...shown, upperKey }))}
            </View>
            <View style={styles.lower}>{renderPane(localPane, [localPane], () => {})}</View>
          </>
        ) : (
          <View style={[styles.lower, singlePane.key !== "local" && styles.raised]}>
            {renderPane(singlePane, [...upperPanes, localPane], (key) =>
              setShown({ ...shown, key }),
            )}
          </View>
        ))}
    </View>
  );
}

function createPanes(
  repository: Repository,
  previewedRepository: Repository | undefined,
  goal: Repository | undefined,
): Pane[] {
  const { remote, original } = repository;
  const panes: Pane[] = [
    {
      key: "local",
      title: goal ? "Yours" : "Your machine",
      name: "Your timeline",
      view: withPreview(
        createLocalView(repository),
        previewedRepository && createLocalView(previewedRepository),
      ),
      source: repository,
      pullRequests: [],
    },
  ];
  if (goal) {
    panes.push({
      key: "goal",
      title: "Goal",
      name: "The goal",
      view: createGoalView(goal),
      source: goal,
      pullRequests: [],
    });
    return panes;
  }
  if (original) {
    const nextOriginal = previewedRepository?.original;
    panes.push({
      key: "original",
      title: "The original",
      name: "Timeline of the original on GitHub",
      view: withPreview(createRemoteView(original), nextOriginal && createRemoteView(nextOriginal)),
      source: original,
      pullRequests: original.pullRequests,
    });
  }
  if (remote) {
    const nextRemote = previewedRepository?.remote;
    panes.push({
      key: "remote",
      title: original ? "Your fork" : "GitHub",
      name: original ? "Timeline of your fork on GitHub" : "Timeline on GitHub",
      view: withPreview(createRemoteView(remote), nextRemote && createRemoteView(nextRemote)),
      source: remote,
      pullRequests: remote.pullRequests,
    });
  }
  return panes;
}

type ChoiceProps = { title: string; isShown: boolean; onChoose?: () => void };

function Choice({ title, isShown, onChoose }: ChoiceProps) {
  const text = (
    <AppText
      variant={isShown ? "strong" : "body"}
      maxFontSizeMultiplier={1.2}
      style={[styles.choiceText, !isShown && styles.muted]}
    >
      {title}
    </AppText>
  );
  if (!onChoose) return <View style={styles.choice}>{text}</View>;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: isShown }}
      onPress={onChoose}
      style={[styles.choice, styles.choiceButton, isShown && styles.choiceShown]}
    >
      {text}
    </Pressable>
  );
}

function PullRequests({
  pullRequests,
  hidesTitles,
}: {
  pullRequests: PullRequest[];
  hidesTitles: boolean;
}) {
  return (
    <View style={styles.pullRequests} pointerEvents="none">
      {pullRequests.map(({ number, title, state }) => (
        <View
          key={number}
          accessible
          accessibilityLabel={`${state === "open" ? "Open" : "Merged"} pull request ${number}: ${title}`}
          style={[styles.pullRequest, state === "open" && styles.pullRequestOpen]}
        >
          <AppText
            variant="small"
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[styles.pullRequestText, state === "open" && styles.pullRequestTextOpen]}
          >
            {`${state === "open" ? "Open" : "Merged"} #${number}${hidesTitles ? "" : ` ${title}`}`}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, borderBottomWidth: 1, borderColor: COLORS.line },
  upper: {
    flex: 4,
    borderBottomWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.fieldRaised,
  },
  lower: { flex: 5 },
  raised: { backgroundColor: COLORS.fieldRaised },
  pane: { flex: 1 },
  timeline: { flex: 1 },
  heading: {
    position: "absolute",
    top: 0,
    left: SPACE.large,
    right: SPACE.medium,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: SPACE.medium,
  },
  choices: { flexDirection: "row", gap: SPACE.large },
  choice: { paddingTop: 8 },
  choiceButton: {
    minHeight: TOUCH_SIZE - 6,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  choiceShown: { borderBottomColor: COLORS.gold },
  choiceText: { fontSize: 15, lineHeight: 20 },
  muted: { color: COLORS.inkMuted },
  pullRequests: { flexShrink: 1, alignItems: "flex-end", gap: 4, paddingTop: 8 },
  pullRequest: {
    maxWidth: "100%",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: COLORS.fieldDeep,
  },
  pullRequestOpen: { backgroundColor: COLORS.relief },
  pullRequestText: { fontSize: 13, lineHeight: 18, color: COLORS.ink },
  pullRequestTextOpen: { color: COLORS.fieldDeep },
});

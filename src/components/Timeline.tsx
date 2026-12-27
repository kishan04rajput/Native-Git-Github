import { Canvas, Picture } from "@shopify/react-native-skia";
import { useIsFocused } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector, useCompetingGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTimelineAnimation } from "@/hooks/useTimelineAnimation";
import { COLORS, FONTS, RADIUS } from "@/theme";
import { ARRIVING_HEAD_KEY, getLabelKey, HEAD_KEY, measureTimeline } from "@/timeline/geometry";
import { describeView, getStrandName, type GraphLabel, type GraphView } from "@/timeline/graph-view";
import { layOutTimeline, type PlacedCommit } from "@/timeline/layout";
import type { MovingPoints } from "@/timeline/moving-points";
import { getStrandColor } from "@/timeline/palette";
import { createScene } from "@/timeline/scene";

type TimelineProps = {
  view: GraphView;
  /** Names this copy of the history, for example "Your timeline". */
  name: string;
  onSelectCommit?: (commitId: string) => void;
  /** Set where the timeline sits in a page that scrolls up and down itself. */
  onlyPansSideways?: boolean;
  /** Set while the timeline is scrolled out of sight. */
  isPaused?: boolean;
  style?: StyleProp<ViewStyle>;
};

const KNOT_TOUCH_RADIUS = 24;
const CAPTION_TOP = 14;
/** The void goes on past the history, so it has no edges when the timeline is zoomed out. */
const VOID_OVERLAP = 2000;
const LABEL_WIDTH = 176;
const LABEL_HEIGHT = 22;
/** Captions have a fixed place between the lanes, so large system fonts only fit up to here. */
const MAX_FONT_SCALE = 1.15;

export function Timeline({
  view,
  name,
  onSelectCommit,
  onlyPansSideways = false,
  isPaused = false,
  style,
}: TimelineProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  /** The commit that shows its whole message. Belongs to the view it was tapped in. */
  const [selected, setSelected] = useState<{ commitId: string; view: GraphView } | null>(null);
  const isFocused = useIsFocused();
  const isStill = useReducedMotion();

  const layout = useMemo(() => layOutTimeline(view), [view]);
  const geometry = useMemo(() => measureTimeline(view, layout, size), [view, layout, size]);
  const scene = useMemo(
    () =>
      createScene(
        layout,
        geometry,
        view.head?.commitId ?? null,
        view.preview?.headCommitId ?? view.head?.commitId ?? null,
      ),
    [layout, geometry, view],
  );
  const { picture, points, scrollX, scrollY, zoom, moveGesture } = useTimelineAnimation({
    scene,
    size,
    isActive: isFocused && !isPaused,
    isStill,
    onlyPansSideways,
  });

  const selectableIds = useMemo(
    () => layout.commits.filter(({ change }) => change !== "arriving").map(({ id }) => id),
    [layout],
  );
  const select = (commitId: string | null) => {
    setSelected(commitId === null ? null : { commitId, view });
    if (commitId !== null) onSelectCommit?.(commitId);
  };
  const tap = useTapGesture({
    onActivate: ({ x, y }) => {
      "worklet";
      const contentX = (x + scrollX.get()) / zoom.get();
      const contentY = (y + scrollY.get()) / zoom.get();
      let nearestId: string | null = null;
      let nearestDistance = KNOT_TOUCH_RADIUS / Math.min(zoom.get(), 1);
      for (const commitId of selectableIds) {
        const point = points.get()[commitId];
        if (!point) continue;
        const distance = Math.hypot(point.x - contentX, point.y - contentY);
        if (distance >= nearestDistance) continue;
        nearestDistance = distance;
        nearestId = commitId;
      }
      scheduleOnRN(select, nearestId);
    },
  });
  const gesture = useCompetingGestures(moveGesture, tap);

  const contentStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -scrollX.get() },
      { translateY: -scrollY.get() },
      { scale: zoom.get() },
    ],
  }));
  const voidTitleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(scrollX.get() / zoom.get(), 0) }],
  }));
  const selectedId = selected?.view === view ? selected.commitId : null;

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[styles.stage, style]}
        onLayout={({ nativeEvent }) => {
          const width = Math.floor(nativeEvent.layout.width);
          const height = Math.floor(nativeEvent.layout.height);
          if (width !== size.width || height !== size.height) setSize({ width, height });
        }}
      >
        <View
          accessible
          accessibilityLabel={`${name}. ${describeView(view)}`}
          style={StyleSheet.absoluteFill}
        />
        {geometry.voidTop !== null && (
          <Animated.View style={[styles.content, contentStyle]} pointerEvents="none">
            <View style={[styles.void, { top: geometry.voidTop, width: geometry.contentWidth + 2 * VOID_OVERLAP }]}>
              <Animated.View style={voidTitleStyle}>
                <Text style={styles.voidTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  The void
                </Text>
              </Animated.View>
            </View>
          </Animated.View>
        )}
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Picture picture={picture} />
        </Canvas>
        {size.width > 0 && (
          <Animated.View style={[styles.content, contentStyle]}>
            {layout.commits.map((commit) => (
              <Commit
                key={commit.id}
                commit={commit}
                points={points}
                width={geometry.columnWidth - 12}
                hidesHash={view.hidesHashes ?? false}
                isSelected={commit.id === selectedId}
                onSelect={onSelectCommit && select}
              />
            ))}
            {view.labels.map((label) => (
              <Label
                key={getLabelKey(label)}
                name={label.name}
                pointKey={getLabelKey(label)}
                points={points}
                color={getStrandColor(layout.strandNames, getStrandName(label))}
                kind={label.kind}
                change={label.change}
                isCurrent={
                  label.kind === "branch" &&
                  label.name === view.head?.branch &&
                  label.change !== "arriving"
                }
              />
            ))}
            {view.head && <Label name="HEAD" pointKey={HEAD_KEY} points={points} kind="head" />}
            {view.preview?.headCommitId && (
              <Label
                name="HEAD"
                pointKey={ARRIVING_HEAD_KEY}
                points={points}
                kind="head"
                change="arriving"
              />
            )}
          </Animated.View>
        )}
      </View>
    </GestureDetector>
  );
}

type CommitProps = {
  commit: PlacedCommit;
  points: SharedValue<MovingPoints>;
  width: number;
  hidesHash: boolean;
  isSelected: boolean;
  onSelect?: (commitId: string) => void;
};

/** The caption of a commit. The canvas draws the knot above it. */
function Commit({ commit, points, width, hidesHash, isSelected, onSelect }: CommitProps) {
  const { id, message, isUnreachable, change } = commit;
  const isArriving = change === "arriving";
  const placeStyle = usePointStyle(points, id);

  return (
    <Animated.View
      accessible={!isArriving}
      importantForAccessibility={isArriving ? "no-hide-descendants" : "yes"}
      accessibilityElementsHidden={isArriving}
      accessibilityRole={onSelect ? "button" : undefined}
      accessibilityLabel={`${isUnreachable ? "Unreachable commit" : "Commit"}${hidesHash ? "" : ` ${id}`}: ${message}`}
      accessibilityHint={onSelect && "Inserts its hash into the terminal"}
      accessibilityActions={onSelect && [{ name: "activate" }]}
      onAccessibilityAction={() => onSelect?.(id)}
      style={[
        styles.commit,
        { width, left: -width / 2 },
        isSelected && styles.commitSelected,
        placeStyle,
      ]}
    >
      <View
        style={[
          styles.caption,
          isSelected && styles.captionSelected,
          change !== null && styles.changing,
        ]}
      >
        <Text
          numberOfLines={isSelected ? undefined : 1}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={[styles.message, isUnreachable && styles.muted]}
        >
          {message}
        </Text>
        {!hidesHash && (
          <Text style={styles.hash} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {id}
          </Text>
        )}
      </View>
    </Animated.View>
  );
}

type LabelProps = {
  name: string;
  pointKey: string;
  points: SharedValue<MovingPoints>;
  kind: GraphLabel["kind"] | "head";
  color?: string;
  change?: GraphLabel["change"];
  isCurrent?: boolean;
};

function Label({
  name,
  pointKey,
  points,
  kind,
  color = COLORS.ink,
  change,
  isCurrent = false,
}: LabelProps) {
  const placeStyle = usePointStyle(points, pointKey);
  const isFilled = change !== "arriving" && (isCurrent || kind === "head");
  const isDashed = change === "arriving" || kind === "remote-branch" || kind === "tag";

  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.labelPlace, placeStyle]}
    >
      <View
        style={[
          styles.label,
          { borderColor: color, backgroundColor: isFilled ? color : COLORS.field },
          isDashed && styles.labelDashed,
          change === "leaving" && styles.changing,
          change === "arriving" && styles.labelArriving,
        ]}
      >
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={[
            styles.labelText,
            { color: isFilled ? COLORS.fieldDeep : color },
            isFilled && styles.labelTextStrong,
          ]}
        >
          {name}
        </Text>
      </View>
    </Animated.View>
  );
}

function usePointStyle(points: SharedValue<MovingPoints>, pointKey: string) {
  return useAnimatedStyle(() => {
    const point = points.get()[pointKey];
    return {
      opacity: point?.presence ?? 0,
      transform: [{ translateX: point?.x ?? 0 }, { translateY: point?.y ?? 0 }],
    };
  });
}

const styles = StyleSheet.create({
  stage: { overflow: "hidden" },
  content: { position: "absolute", left: 0, top: 0, width: 0, height: 0, transformOrigin: "0 0" },
  void: {
    position: "absolute",
    left: -VOID_OVERLAP,
    height: VOID_OVERLAP,
    paddingLeft: VOID_OVERLAP,
    backgroundColor: COLORS.fieldDeep,
  },
  voidTitle: {
    alignSelf: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 8,
    fontFamily: FONTS.text,
    fontSize: 14,
    color: COLORS.inkMuted,
  },
  commit: { position: "absolute", top: -22, paddingTop: 22 + CAPTION_TOP, alignItems: "center" },
  commitSelected: { zIndex: 10 },
  caption: { maxWidth: "100%", paddingHorizontal: 4, paddingVertical: 2, borderRadius: 4 },
  captionSelected: { backgroundColor: COLORS.fieldDeep },
  message: {
    fontFamily: FONTS.text,
    fontSize: 14,
    lineHeight: 17,
    textAlign: "center",
    color: COLORS.ink,
    // Keeps the text readable where a strand passes behind it.
    textShadowColor: COLORS.field,
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 0 },
  },
  muted: { color: COLORS.inkMuted },
  hash: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    lineHeight: 15,
    textAlign: "center",
    color: COLORS.inkMuted,
  },
  changing: { opacity: 0.55 },
  labelPlace: {
    position: "absolute",
    left: -LABEL_WIDTH / 2,
    top: -LABEL_HEIGHT / 2,
    width: LABEL_WIDTH,
    alignItems: "center",
  },
  label: {
    maxWidth: "100%",
    height: LABEL_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: 8,
    borderWidth: 1,
    borderRadius: RADIUS - 1,
  },
  labelDashed: { borderStyle: "dashed" },
  labelArriving: { opacity: 0.85 },
  labelText: { fontFamily: FONTS.mono, fontSize: 13, lineHeight: 17 },
  labelTextStrong: { fontFamily: FONTS.monoStrong },
});

import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { CHAPTERS } from "@/content/chapters";
import type { Chapter } from "@/content/types";
import { COLORS, SPACE } from "@/theme";
import { MAIN_COLOR } from "@/timeline/palette";
import { AppText } from "./AppText";

const SIDE_COLOR = "#ff8b6b";
const MAIN_X = 14;
const SIDE_X = 44;
const TEXT_X = 72;
const JOINT_HEIGHT = 72;
const RAIL_WIDTH = 3;

export type ChapterMapRow =
  | { key: string; kind: "chapter"; chapter: Chapter }
  | { key: string; kind: "fork" | "merge" };

/** The table of contents, drawn as the Git graph it describes. */
export const CHAPTER_MAP_ROWS: ChapterMapRow[] = CHAPTERS.flatMap((chapter, position) => {
  const row: ChapterMapRow = { key: chapter.slug, kind: "chapter", chapter };
  const previousTrack = CHAPTERS[position - 1]?.track ?? "main";
  if (chapter.track === previousTrack) return [row];
  const kind = chapter.track === "rewriting" ? "fork" : "merge";
  return [{ key: kind, kind }, row];
});

export function ChapterRow({ chapter, isCompleted }: { chapter: Chapter; isCompleted: boolean }) {
  const isSide = chapter.track === "rewriting";
  const color = isSide ? SIDE_COLOR : MAIN_COLOR;
  return (
    <View style={styles.row}>
      <Rail x={MAIN_X} color={MAIN_COLOR} />
      {isSide && <Rail x={SIDE_X} color={SIDE_COLOR} />}
      <View
        style={[
          styles.knot,
          { left: (isSide ? SIDE_X : MAIN_X) - 11, borderColor: color },
        ]}
      >
        <View style={[styles.knotCore, isCompleted && { backgroundColor: color }]} />
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({ pathname: "/learn/[chapter]", params: { chapter: chapter.slug } })
        }
        style={({ pressed }) => [styles.text, pressed && styles.pressed]}
      >
        <AppText variant="title">{chapter.title}</AppText>
        <AppText style={styles.muted}>
          {chapter.summary}
          {isCompleted && <AppText style={styles.finished}> Finished.</AppText>}
        </AppText>
        <AppText variant="mono" style={styles.commands}>
          {chapter.commands.join(", ")}
        </AppText>
      </Pressable>
    </View>
  );
}

export function JointRow({ kind }: { kind: "fork" | "merge" }) {
  const [startX, endX] = kind === "fork" ? [MAIN_X, SIDE_X] : [SIDE_X, MAIN_X];
  const middle = JOINT_HEIGHT / 2;
  const path = Skia.PathBuilder.Make()
    .moveTo(startX, 0)
    .cubicTo(startX, middle, endX, middle, endX, JOINT_HEIGHT)
    .detach();
  return (
    <View style={styles.joint}>
      <Rail x={MAIN_X} color={MAIN_COLOR} />
      <Canvas style={[styles.jointCurve, kind === "fork" ? styles.atBottom : styles.atTop]}>
        <Path path={path} style="stroke" strokeWidth={RAIL_WIDTH} color={SIDE_COLOR} />
      </Canvas>
      {kind === "fork" && (
        <AppText style={styles.text}>
          Rewriting history is a side branch. Skip it for now if you like, and come back later.
        </AppText>
      )}
    </View>
  );
}

function Rail({ x, color }: { x: number; color: string }) {
  return <View style={[styles.rail, { left: x - RAIL_WIDTH / 2, backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  row: { marginHorizontal: SPACE.large },
  rail: { position: "absolute", top: 0, bottom: 0, width: RAIL_WIDTH },
  knot: {
    position: "absolute",
    top: 20,
    width: 22,
    height: 22,
    padding: 2,
    borderWidth: 2,
    borderRadius: 11,
    backgroundColor: COLORS.field,
  },
  knotCore: { flex: 1, borderRadius: 8 },
  text: { marginLeft: TEXT_X, paddingVertical: 18, gap: 4 },
  pressed: { opacity: 0.6 },
  muted: { color: COLORS.inkMuted },
  finished: { color: COLORS.relief },
  commands: { fontSize: 14, color: COLORS.inkMuted },
  joint: { marginHorizontal: SPACE.large, minHeight: JOINT_HEIGHT },
  jointCurve: { position: "absolute", left: 0, width: SIDE_X + 4, height: JOINT_HEIGHT },
  atTop: { top: 0 },
  atBottom: { bottom: 0 },
});

import { ScrollView, StyleSheet, View } from "react-native";
import type { CommandPreview } from "@/session/command-preview";
import { COLORS, SPACE } from "@/theme";
import { AppText } from "./AppText";
import { RichText } from "./RichText";

type PreviewNoteProps = { condition: string; preview: CommandPreview };

/** Says what the typed command would do. */
export function PreviewNote({ condition, preview }: PreviewNoteProps) {
  const { summary, resetOptions } = preview;
  return (
    <ScrollView
      style={styles.note}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="always"
    >
      <AppText variant="small">
        <AppText variant="strong" style={styles.condition}>
          {condition}
        </AppText>{" "}
        <RichText text={summary || "Your files and history stay as they are."} />
      </AppText>
      {resetOptions.length > 0 && (
        <View style={styles.options}>
          {resetOptions.map(({ mode, isChosen, effect }) => (
            <View
              key={mode}
              accessible
              accessibilityState={{ selected: isChosen }}
              style={styles.option}
            >
              <AppText variant="mono" style={[styles.mode, isChosen && styles.modeChosen]}>
                {mode}
              </AppText>
              <AppText variant="small" style={[styles.effect, isChosen && styles.effectChosen]}>
                <RichText text={effect} />
              </AppText>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  note: { flexGrow: 0, maxHeight: 132, borderTopWidth: 1, borderTopColor: COLORS.line },
  content: { paddingHorizontal: SPACE.large, paddingVertical: SPACE.small },
  condition: { fontSize: 15, lineHeight: 21 },
  options: { marginTop: 6, gap: 2 },
  option: { flexDirection: "row", gap: SPACE.medium },
  mode: { width: 76, fontSize: 14, lineHeight: 21, color: COLORS.inkMuted },
  modeChosen: { color: COLORS.gold },
  effect: { flex: 1 },
  effectChosen: { color: COLORS.ink },
});

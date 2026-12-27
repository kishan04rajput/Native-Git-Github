import Slider from "@react-native-community/slider";
import { StyleSheet, View } from "react-native";
import type { Moment, SandboxHistory } from "@/session/sandbox-history";
import { COLORS, SPACE, TOUCH_SIZE } from "@/theme";
import { AppText } from "./AppText";
import { HeaderButton } from "./HeaderButton";

type RewindSliderProps = {
  history: SandboxHistory;
  onRewind: (position: number) => void;
};

/** Drags the sandbox back and forth through everything that changed it. */
export function RewindSlider({ history: { moments, position }, onRewind }: RewindSliderProps) {
  const lastPosition = moments.length - 1;
  const { command } = moments[position];
  const step = position === 0 ? "" : `${position} of ${lastPosition}: `;
  const cause = describeCause(moments[position], position);
  const isNow = position === lastPosition;

  return (
    <View style={styles.area}>
      <View style={styles.line}>
        <AppText variant="strong" maxFontSizeMultiplier={1.3} style={styles.title}>
          Rewind
        </AppText>
        <Slider
          // On iOS an existing slider limits a new value to its old maximum.
          key={lastPosition}
          accessibilityLabel="Rewind"
          accessibilityValue={{ text: `${step}${cause}` }}
          minimumValue={0}
          maximumValue={lastPosition}
          step={1}
          value={position}
          onValueChange={(value) => {
            if (Math.round(value) !== position) onRewind(Math.round(value));
          }}
          minimumTrackTintColor={COLORS.gold}
          maximumTrackTintColor={COLORS.line}
          thumbTintColor={COLORS.gold}
          style={styles.slider}
        />
      </View>
      <View style={styles.line}>
        <AppText
          variant="small"
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
          accessible={false}
          style={styles.cause}
        >
          {step}
          <AppText variant={command ? "mono" : "small"} style={styles.command}>
            {cause}
          </AppText>
        </AppText>
        {/* Hidden instead of removed, so nothing moves while the slider is dragged. */}
        <View
          pointerEvents={isNow ? "none" : "auto"}
          accessibilityElementsHidden={isNow}
          importantForAccessibility={isNow ? "no-hide-descendants" : "auto"}
          style={isNow && styles.hidden}
        >
          <HeaderButton title="Back to now" onPress={() => onRewind(lastPosition)} />
        </View>
      </View>
    </View>
  );
}

function describeCause({ command }: Moment, position: number): string {
  if (position === 0) return "Where you started";
  return command?.split("\n")[0] ?? "a teammate pushed";
}

const styles = StyleSheet.create({
  area: { paddingLeft: SPACE.large, paddingRight: SPACE.medium },
  line: { flexDirection: "row", alignItems: "center", gap: SPACE.medium },
  title: { fontSize: 16 },
  slider: { flex: 1, height: TOUCH_SIZE - 6 },
  cause: { flex: 1 },
  command: { fontSize: 14, color: COLORS.ink },
  hidden: { opacity: 0 },
});

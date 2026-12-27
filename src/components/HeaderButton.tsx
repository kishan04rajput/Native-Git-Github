import { Pressable, StyleSheet } from "react-native";
import { COLORS, SPACE, TOUCH_SIZE } from "@/theme";
import { AppText } from "./AppText";

export function HeaderButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.button}>
      <AppText variant="strong" maxFontSizeMultiplier={1.2} style={styles.text}>
        {title}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: TOUCH_SIZE, justifyContent: "center", paddingHorizontal: SPACE.small },
  text: { fontSize: 16, color: COLORS.gold },
});

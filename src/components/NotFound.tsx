import { Link, Stack } from "expo-router";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLORS, SPACE } from "@/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";

export function NotFound() {
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <Stack.Screen options={{ title: "" }} />
      <AppText variant="headline" accessibilityRole="header">
        This page never happened
      </AppText>
      <AppText style={styles.text}>
        No timeline leads to this address. The chapters are all still where you left them.
      </AppText>
      <View style={styles.buttons}>
        <Link dismissTo asChild href="/">
          <Button title="See the chapters" kind="primary" />
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: SPACE.large, gap: SPACE.large, backgroundColor: COLORS.field },
  text: { color: COLORS.inkMuted },
  buttons: { flexDirection: "row" },
});

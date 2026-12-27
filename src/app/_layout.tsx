import { AtkinsonHyperlegibleMono_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-mono/400Regular";
import { AtkinsonHyperlegibleMono_600SemiBold } from "@expo-google-fonts/atkinson-hyperlegible-mono/600SemiBold";
import { AtkinsonHyperlegibleNext_400Regular } from "@expo-google-fonts/atkinson-hyperlegible-next/400Regular";
import { AtkinsonHyperlegibleNext_600SemiBold } from "@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold";
import { useFonts } from "expo-font";
import { DarkTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { COLORS, FONTS } from "@/theme";

/** Puts the tabs below a chapter that was opened with a link. */
export const unstable_settings = { anchor: "(tabs)" };

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [areFontsLoaded, fontError] = useFonts({
    [FONTS.text]: AtkinsonHyperlegibleNext_400Regular,
    [FONTS.textStrong]: AtkinsonHyperlegibleNext_600SemiBold,
    [FONTS.mono]: AtkinsonHyperlegibleMono_400Regular,
    [FONTS.monoStrong]: AtkinsonHyperlegibleMono_600SemiBold,
    [FONTS.display]: require("../../assets/fonts/Anybody.ttf"),
  });
  // Without the fonts the app still works, so an error doesn't keep it closed.
  const isReady = areFontsLoaded || fontError !== null;

  useEffect(() => {
    if (isReady) SplashScreen.hideAsync();
  }, [isReady]);

  if (!isReady) return null;
  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={DarkTheme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: COLORS.field },
            headerTintColor: COLORS.gold,
            headerTitleStyle: { fontFamily: FONTS.textStrong, color: COLORS.ink },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: "minimal",
            contentStyle: { backgroundColor: COLORS.field },
            // Dragging the timeline must not leave the chapter. The left edge still goes back.
            fullScreenGestureEnabled: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: COLORS.field } });

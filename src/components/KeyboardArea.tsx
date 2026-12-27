import { useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View, type HostInstance } from "react-native";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";

/** Keeps its content above the keyboard, wherever on the screen it starts. */
export function KeyboardArea({ children }: { children: ReactNode }) {
  const [top, setTop] = useState(0);
  const areaRef = useRef<HostInstance>(null);
  const isKeyboardVisible = useKeyboardVisible();
  return (
    <View
      ref={areaRef}
      collapsable={false}
      style={styles.area}
      onLayout={() => areaRef.current?.measureInWindow((_x, y) => setTop(Math.max(y, 0)))}
    >
      <KeyboardAvoidingView
        behavior="padding"
        // Android edge-to-edge can leave stale padding after the keyboard hides.
        enabled={Platform.OS === "ios" || isKeyboardVisible}
        keyboardVerticalOffset={top}
        style={styles.area}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({ area: { flex: 1 } });

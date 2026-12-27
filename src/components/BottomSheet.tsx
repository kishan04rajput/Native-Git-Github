import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { COLORS, SPACE } from "@/theme";
import { AppText } from "./AppText";
import { HeaderButton } from "./HeaderButton";

type BottomSheetProps = {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  /** Set for long lists, which scroll inside the sheet. */
  isTall?: boolean;
  children: ReactNode;
};

export function BottomSheet({ title, isOpen, onClose, isTall, children }: BottomSheetProps) {
  const { height } = useWindowDimensions();
  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={["portrait", "landscape"]}
      onRequestClose={onClose}
    >
      {/* Around the sheet, because behind it the tab bar takes up part of the safe area. */}
      <SafeAreaProvider>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          style={styles.outside}
        />
        <SafeAreaView
          accessibilityViewIsModal
          edges={["bottom", "left", "right"]}
          style={[styles.sheet, { maxHeight: height * 0.9 }, isTall && { height: height * 0.8 }]}
        >
          <View style={styles.heading}>
            <AppText variant="title" accessibilityRole="header" style={styles.title}>
              {title}
            </AppText>
            <HeaderButton title="Close" onPress={onClose} />
          </View>
          {children}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  outside: { flex: 1 },
  sheet: {
    backgroundColor: COLORS.fieldRaised,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: COLORS.line,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: SPACE.large,
    paddingRight: SPACE.medium,
    paddingVertical: SPACE.small,
  },
  title: { flex: 1 },
});

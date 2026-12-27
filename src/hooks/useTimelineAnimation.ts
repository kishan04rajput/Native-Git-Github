import { Skia } from "@shopify/react-native-skia";
import { useEffect, useMemo } from "react";
import {
  cancelAnimation,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withDecay,
  withTiming,
} from "react-native-reanimated";
import { usePanGesture, usePinchGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import { scheduleOnUI } from "react-native-worklets";
import { drawTimeline } from "@/timeline/draw-timeline";
import { movePoints, retarget, type MovingPoints } from "@/timeline/moving-points";
import type { TimelineScene } from "@/timeline/scene";

/** Waves are slow, so they look the same with half the frames and cost half the battery. */
const IDLE_FRAME_SECONDS = 1 / 31;
const SCROLL_MILLISECONDS = 450;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;

interface TimelineAnimationOptions {
  scene: TimelineScene;
  size: { width: number; height: number };
  isActive: boolean;
  isStill: boolean;
  /** Set where the timeline sits in a page that scrolls up and down itself. */
  onlyPansSideways: boolean;
}

/** Moves and draws the timeline on the UI thread. React only decides what is in the scene. */
export function useTimelineAnimation({
  scene,
  size,
  isActive,
  isStill,
  onlyPansSideways,
}: TimelineAnimationOptions) {
  const recorder = useMemo(() => Skia.PictureRecorder(), []);
  const currentScene = useSharedValue<TimelineScene | null>(null);
  const points = useSharedValue<MovingPoints>({});
  const emptiness = useSharedValue(1);
  const elapsedSeconds = useSharedValue(0);
  const secondsSinceDrawing = useSharedValue(0);
  const scrollX = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const zoom = useSharedValue(1);
  const stage = useSharedValue(size);
  const gestureStart = useSharedValue({ scrollX: 0, scrollY: 0, zoom: 1, focalX: 0, focalY: 0 });

  /** The range one axis can scroll in. Content that is smaller than the stage is centred. */
  const getRange = (contentLength: number, stageLength: number, zoomLevel: number) => {
    "worklet";
    const overflow = contentLength * zoomLevel - stageLength;
    return overflow > 0 ? [0, overflow] : [overflow / 2, overflow / 2];
  };
  const clampScroll = (value: number, axis: "x" | "y", zoomLevel: number) => {
    "worklet";
    const shownScene = currentScene.get();
    if (!shownScene) return 0;
    const { contentWidth, contentHeight } = shownScene;
    const [first, last] =
      axis === "x"
        ? getRange(contentWidth, stage.get().width, zoomLevel)
        : getRange(contentHeight, stage.get().height, zoomLevel);
    return Math.min(Math.max(value, first), last);
  };

  useEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    scheduleOnUI(() => {
      "worklet";
      const isOpening = currentScene.get() === null;
      const hasResized =
        stage.get().width !== size.width || stage.get().height !== size.height;
      stage.set(size);
      currentScene.set(scene);
      if (isOpening) emptiness.set(scene.commits.length === 0 ? 1 : 0);
      points.set(retarget(points.get(), scene, isOpening));

      const scrollTo = (x: number, y: number) => {
        const nextX = clampScroll(x, "x", zoom.get());
        const nextY = clampScroll(y, "y", zoom.get());
        cancelAnimation(scrollX);
        cancelAnimation(scrollY);
        const isInstant = isOpening || isStill || hasResized;
        scrollX.set(isInstant ? nextX : withTiming(nextX, { duration: SCROLL_MILLISECONDS }));
        scrollY.set(isInstant ? nextY : withTiming(nextY, { duration: SCROLL_MILLISECONDS }));
      };
      const { focus } = scene;
      if (!focus) {
        scrollTo(scrollX.get(), scrollY.get());
        return;
      }
      const focusX = focus.x * zoom.get();
      const focusY = focus.y * zoom.get();
      const isInView =
        focusX > scrollX.get() + 60 &&
        focusX < scrollX.get() + size.width - 90 &&
        focusY > scrollY.get() + 70 &&
        focusY < scrollY.get() + size.height - 50;
      if (isInView) scrollTo(scrollX.get(), scrollY.get());
      else scrollTo(focusX - size.width * 0.62, focusY - size.height * 0.55);
    });
    // The shared values never change their identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, size, isStill]);

  const frameCallback = useFrameCallback(({ timeSincePreviousFrame }) => {
    "worklet";
    const shownScene = currentScene.get();
    if (!shownScene) return;
    // Capped, so returning to the app doesn't cause a jump.
    const deltaSeconds = Math.min((timeSincePreviousFrame ?? 0) / 1000, 0.05);
    const nextPoints = movePoints(points.get(), deltaSeconds, isStill);
    if (nextPoints) points.set(nextPoints);

    const targetEmptiness = shownScene.commits.length === 0 ? 1 : 0;
    if (Math.abs(targetEmptiness - emptiness.get()) > 0.005) {
      const ratio = isStill ? 1 : (1 - Math.exp(-5 * deltaSeconds)) * 0.6;
      emptiness.set(emptiness.get() + (targetEmptiness - emptiness.get()) * ratio);
    }
    if (isStill) return;
    secondsSinceDrawing.set(secondsSinceDrawing.get() + deltaSeconds);
    if (!nextPoints && secondsSinceDrawing.get() < IDLE_FRAME_SECONDS) return;
    elapsedSeconds.set(elapsedSeconds.get() + secondsSinceDrawing.get());
    secondsSinceDrawing.set(0);
  }, false);

  useEffect(() => {
    frameCallback.setActive(isActive);
    return () => frameCallback.setActive(false);
  }, [frameCallback, isActive]);

  const picture = useDerivedValue(() =>
    drawTimeline(
      recorder,
      currentScene.get() ?? { commits: [], targets: [], contentWidth: 0, contentHeight: 0, focus: null },
      points.get(),
      { scrollX: scrollX.get(), scrollY: scrollY.get(), zoom: zoom.get(), ...stage.get() },
      elapsedSeconds.get(),
      emptiness.get(),
    ),
  );

  const pan = usePanGesture({
    // The left edge belongs to the gesture that goes back.
    hitSlop: { left: -24 },
    maxPointers: 1,
    minDistance: onlyPansSideways ? undefined : 8,
    activeOffsetX: onlyPansSideways ? [-10, 10] : undefined,
    failOffsetY: onlyPansSideways ? [-10, 10] : undefined,
    onActivate: () => {
      "worklet";
      cancelAnimation(scrollX);
      cancelAnimation(scrollY);
    },
    onUpdate: ({ changeX, changeY }) => {
      "worklet";
      scrollX.set(clampScroll(scrollX.get() - changeX, "x", zoom.get()));
      if (!onlyPansSideways) scrollY.set(clampScroll(scrollY.get() - changeY, "y", zoom.get()));
    },
    onDeactivate: ({ velocityX, velocityY }) => {
      "worklet";
      const shownScene = currentScene.get();
      if (!shownScene || isStill) return;
      const { contentWidth, contentHeight } = shownScene;
      const { width, height } = stage.get();
      const [left, right] = getRange(contentWidth, width, zoom.get());
      const [top, bottom] = getRange(contentHeight, height, zoom.get());
      scrollX.set(withDecay({ velocity: -velocityX, clamp: [left, right] }));
      if (!onlyPansSideways) scrollY.set(withDecay({ velocity: -velocityY, clamp: [top, bottom] }));
    },
  });

  const pinch = usePinchGesture({
    onActivate: ({ focalX, focalY }) => {
      "worklet";
      cancelAnimation(scrollX);
      cancelAnimation(scrollY);
      gestureStart.set({
        scrollX: scrollX.get(),
        scrollY: scrollY.get(),
        zoom: zoom.get(),
        focalX,
        focalY,
      });
    },
    onUpdate: ({ scale, focalX, focalY }) => {
      "worklet";
      const start = gestureStart.get();
      const nextZoom = Math.min(Math.max(start.zoom * scale, MIN_ZOOM), MAX_ZOOM);
      const ratio = nextZoom / start.zoom;
      zoom.set(nextZoom);
      // What was between the fingers stays between them.
      scrollX.set(clampScroll((start.scrollX + start.focalX) * ratio - focalX, "x", nextZoom));
      scrollY.set(clampScroll((start.scrollY + start.focalY) * ratio - focalY, "y", nextZoom));
    },
  });

  const moveGesture = useSimultaneousGestures(pan, pinch);
  return { picture, points, scrollX, scrollY, zoom, moveGesture };
}

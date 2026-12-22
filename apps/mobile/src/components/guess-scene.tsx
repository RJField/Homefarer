import { COOK_SCENE, cookCast, GUESS_THOUGHT, guessSceneShapes, householdCast, type GuessStage } from '@homefarer/shared';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { Shape } from '@/components/avatar';
import { useCookTint } from '@/components/cook-scene';
import { useTheme } from '@/hooks/use-theme';
import { useMe } from '@/lib/queries';

const LABEL: Record<GuessStage, string> = {
  puzzled: 'You in the kitchen, puzzled about what to cook',
  warmer: 'You in the kitchen, thinking of ingredients',
  close: 'You in the kitchen, almost sure of the dish',
  got_it: 'You in the kitchen, cheering: you have it',
};

/** Whether the person asked their device for less movement. */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setReduce(on));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const native = Platform.OS !== 'web';

/**
 * The person as the cook, working out what they'd like to eat: puzzled, then warmer, then sure. What's on their mind
 * floats a little, and pops when it changes; it keeps still for anyone who prefers less movement.
 */
export function GuessScene({ stage, style }: { stage: GuessStage; style?: StyleProp<ViewStyle> }) {
  const me = useMe();
  const theme = useTheme();
  const tint = useCookTint();
  const still = useReduceMotion();
  const user = me.data?.user;
  const household = me.data?.households[0];
  const drawn = useMemo(() => {
    if (!user) return null;
    const you = { userId: user.id, name: user.name, avatar: user.avatar };
    const cast = cookCast(household ? householdCast(household.members, household.pets) : householdCast([you]), user.id, household?.id ?? user.id);
    const cook = cast ?? cookCast(householdCast([you]), user.id, user.id);
    return cook ? guessSceneShapes(stage, cook, tint) : null;
  }, [user, household, stage, tint]);

  const [drift] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (still) return;
    const to = (toValue: number) => Animated.timing(drift, { toValue, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: native });
    const loop = Animated.loop(Animated.sequence([to(1), to(0)]));
    loop.start();
    return () => loop.stop();
  }, [still, drift]);
  useEffect(() => {
    if (still) return;
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 90, useNativeDriver: native }).start();
  }, [stage, still, pop]);

  if (!drawn) return null;
  const viewBox = `0 0 ${COOK_SCENE.width} ${COOK_SCENE.height}`;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={LABEL[stage]} style={[styles.frame, { backgroundColor: tint.wall, borderColor: theme.border }, style]}>
      <Svg width="100%" height="100%" viewBox={viewBox}>
        {drawn.scene.map((node, i) => (
          <Shape key={i} node={node} />
        ))}
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.thought,
          { transform: [{ translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }, { scale: pop }] },
        ]}>
        <Svg width="100%" height="100%" viewBox={viewBox}>
          {drawn.thought.map((node, i) => (
            <Shape key={i} node={node} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: COOK_SCENE.width / COOK_SCENE.height, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  // Grows from where the thought is, not from the middle of the scene.
  thought: { transformOrigin: `${(GUESS_THOUGHT.x / COOK_SCENE.width) * 100}% ${(GUESS_THOUGHT.y / COOK_SCENE.height) * 100}%` },
});

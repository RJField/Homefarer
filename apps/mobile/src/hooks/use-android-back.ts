import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';

/**
 * Android's back button or gesture does `onBack` instead of leaving the screen, while the screen is in front and
 * `enabled`. For screens whose own close or cancel button does more than go back.
 */
export function useAndroidBack(enabled: boolean, onBack: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android' || !enabled) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack();
        return true;
      });
      return () => subscription.remove();
    }, [enabled, onBack]),
  );
}

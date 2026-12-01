import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Spinner, Text, YStack } from 'tamagui';
import { THEME } from '../../src/constants/theme';
import { supabase } from '../../src/services/supabase';

WebBrowser.maybeCompleteAuthSession();

export default function AuthCallbackScreen() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (active && data.session) {
        router.replace('/');
      }
    };

    void checkSession();

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active && session) {
        router.replace('/');
      }
    });

    const fallbackTimer = setTimeout(async () => {
      if (!active) return;
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      router.replace(data.session ? '/' : '/login');
    }, 4000);

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
      subscription.subscription.unsubscribe();
    };
  }, [router]);

  return (
    <YStack flex={1} alignItems="center" justifyContent="center" backgroundColor={THEME.colors.card} gap="$3">
      <Spinner size="large" color={THEME.colors.primary} />
      <Text fontSize={14} color={THEME.colors.textMuted}>
        Đang hoàn tất đăng nhập...
      </Text>
    </YStack>
  );
}

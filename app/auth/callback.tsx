import React, { useEffect, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Session } from '@supabase/supabase-js';
import { Spinner, Text, YStack } from 'tamagui';
import { THEME } from '../../src/constants/theme';
import { supabase } from '../../src/services/supabase';
import { store, useAppDispatch } from '../../src/store';
import { setAuthLoading, setProfile, setProfileLoaded, setSession } from '../../src/store/slices/authSlice';
import { exchangeOAuthCallbackUrl } from '../../src/utils/oauthCallback';

WebBrowser.maybeCompleteAuthSession();

export default function AuthCallbackScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const url = Linking.useURL();
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const handledRef = useRef(false);

  const navigateWithSession = (session: Session) => {
    if (handledRef.current) return;
    handledRef.current = true;
    if (store.getState().auth.userId !== session.user.id) {
      dispatch(setProfile(null));
      dispatch(setProfileLoaded(false));
      dispatch(setAuthLoading(true));
      dispatch(setSession(session));
    }
    router.replace('/');
  };

  useEffect(() => {
    let active = true;

    const completeFromCallback = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session) {
        navigateWithSession(data.session);
        return;
      }

      const incomingUrl = url ?? (await Linking.getInitialURL());
      if (!active) return;

      if (incomingUrl && (incomingUrl.includes('code=') || incomingUrl.includes('access_token='))) {
        const result = await exchangeOAuthCallbackUrl(incomingUrl);
        if (!active) return;
        if (result.session) {
          navigateWithSession(result.session);
          return;
        }
      } else if (typeof params.code === 'string' && params.code) {
        const { data: sessionData } = await supabase.auth.exchangeCodeForSession(params.code);
        if (!active) return;
        if (sessionData.session) {
          navigateWithSession(sessionData.session);
          return;
        }
      }
    };

    void completeFromCallback();

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active && session) {
        navigateWithSession(session);
      }
    });

    const fallbackTimer = setTimeout(async () => {
      if (!active || handledRef.current) return;
      const { data } = await supabase.auth.getSession();
      if (!active || handledRef.current) return;
      if (data.session) {
        navigateWithSession(data.session);
      } else {
        router.replace('/login');
      }
    }, 5000);

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
      subscription.subscription.unsubscribe();
    };
  }, [url, params.code, router]);

  return (
    <YStack flex={1} alignItems="center" justifyContent="center" backgroundColor={THEME.colors.card} gap="$3">
      <Spinner size="large" color={THEME.colors.primary} />
      <Text fontSize={14} color={THEME.colors.textMuted}>
        Đang hoàn tất đăng nhập...
      </Text>
    </YStack>
  );
}

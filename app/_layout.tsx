import React from 'react';
import { Stack } from 'expo-router';
import { Provider } from 'react-redux';
import { TamaguiProvider } from 'tamagui';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { store } from '../src/store';
import config from '../tamagui.config';
import { ModalProvider } from '../src/components/ModalProvider';
import { useAuthBootstrap } from '../src/hooks/useAuth';

function AuthBootstrap() {
  useAuthBootstrap();
  return null;
}

export default function RootLayout() {
  return (
    //gọi global state để truyền hết vào trong toàn bộ màn hình index.. login..register
    <Provider store={store}>
      <AuthBootstrap />
      <TamaguiProvider config={config} defaultTheme="light">
        <SafeAreaProvider>
          <StatusBar style="dark" />
          <ModalProvider>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="login" options={{ headerShown: false }} />
              <Stack.Screen name="register" options={{ headerShown: false }} />
              <Stack.Screen name="onboarding" options={{ headerShown: false }} />
              <Stack.Screen name="security" options={{ headerShown: false }} />
              <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            </Stack>
          </ModalProvider>
        </SafeAreaProvider>
      </TamaguiProvider>
    </Provider>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Platform, StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import { LanguageProvider } from '../locales/languageContext';
import { useAuth } from '../data/authStore';
import { SplashScreen } from '../components/SplashScreen';

// Inject global CSS border reset for web
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.innerHTML = `
    * { box-sizing: border-box; }
    input, textarea, select, button {
      outline: none !important;
      border: none !important;
      box-shadow: none !important;
      -webkit-appearance: none;
    }
    input:focus, textarea:focus, select:focus {
      outline: none !important;
      border: none !important;
      box-shadow: none !important;
    }
    [data-focusable]:focus { outline: none !important; }
  `;
  document.head.appendChild(style);
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [showSplash, setShowSplash] = useState(true);
  const lastRedirectRef = useRef<string | null>(null);

  const inAuthGroup = segments[0] === 'auth';
  const routeAligned = !isLoading && (isAuthenticated ? !inAuthGroup : inAuthGroup);

  // Redirect IMMEDIATELY once auth hydration completes — even while SplashScreen is still covering
  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated && !inAuthGroup) {
      if (lastRedirectRef.current !== '/auth') {
        lastRedirectRef.current = '/auth';
        if (router.canDismiss?.()) {
          try {
            router.dismissAll();
          } catch {
            /* ignore if root stack has nothing to dismiss */
          }
        }
        router.replace('/auth');
      }
    } else if (isAuthenticated && inAuthGroup) {
      if (lastRedirectRef.current !== '/(tabs)') {
        lastRedirectRef.current = '/(tabs)';
        router.replace('/(tabs)');
      }
    } else {
      lastRedirectRef.current = null;
    }
  }, [isAuthenticated, isLoading, inAuthGroup, segments, router]);

  // Dismiss SplashScreen ONLY after route is already aligned so Dashboard never flashes when logged out
  useEffect(() => {
    if (!showSplash || isLoading) return;

    if (routeAligned) {
      const timer = setTimeout(() => setShowSplash(false), 150);
      return () => clearTimeout(timer);
    }

    // Safety guard so splash never blocks indefinitely if segments take longer to settle
    const fallback = setTimeout(() => setShowSplash(false), 1200);
    return () => clearTimeout(fallback);
  }, [showSplash, isLoading, routeAligned]);

  return (
    <View style={styles.rootContainer}>
      {children}
      {showSplash && (
        <View style={StyleSheet.absoluteFill} pointerEvents="auto">
          <SplashScreen />
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <StatusBar style="dark" backgroundColor={colors.background} />
        <AuthGate>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="auth" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="scan-bill"
              options={{
                headerShown: false,
                presentation: 'fullScreenModal',
              }}
            />
            <Stack.Screen
              name="drawer"
              options={{
                headerShown: false,
                presentation: 'transparentModal',
                animation: 'fade',
              }}
            />
            <Stack.Screen
              name="add-crop"
              options={{
                headerShown: false,
                presentation: 'modal',
              }}
            />
            <Stack.Screen
              name="add-expense"
              options={{
                headerShown: false,
                presentation: 'modal',
              }}
            />
            <Stack.Screen
              name="add-sale"
              options={{
                headerShown: false,
                presentation: 'modal',
              }}
            />
            <Stack.Screen
              name="add-diary-note"
              options={{
                headerShown: false,
                presentation: 'modal',
              }}
            />
            <Stack.Screen
              name="profile"
              options={{
                headerShown: false,
                presentation: 'card',
              }}
            />
            <Stack.Screen
              name="deleted-crops"
              options={{
                headerShown: false,
                presentation: 'card',
              }}
            />
            <Stack.Screen
              name="community"
              options={{
                headerShown: false,
                presentation: 'card',
              }}
            />
          </Stack>
        </AuthGate>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
});

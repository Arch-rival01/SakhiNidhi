import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Image,
  Modal,
  View,
  Pressable,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  useWindowDimensions
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  Home,
  Calendar,
  HandCoins,
  UserCheck,
  FileText,
  Languages,
  Check,
  LogOut
} from 'lucide-react-native';

import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';
import { LANGUAGE_OPTIONS, changeAppLanguage, normalizeLanguageCode } from '../i18n';
import { stopSpeaking } from '../services/permissions';
import {
  clearSharedGroupAuthorization,
  clearUnverifiedMemberCache,
  hasSharedGroupAuthorization,
  setMobileLocalDemoMode,
  startMobileRealtimeSync,
  syncMobileWithCloud
} from '../services/sync';
import JoinGroupScreen from '../screens/JoinGroupScreen';
import HomeScreen from '../screens/HomeScreen';
import MeetingScreen from '../screens/MeetingScreen';
import LoansScreen from '../screens/LoansScreen';
import CkycScreen from '../screens/CkycScreen';
import ReportsScreen from '../screens/ReportsScreen';
import { getMemberAccessContext } from '../services/memberIdentity';

const Tab = createBottomTabNavigator();
const LOCAL_DEMO_BUILD = (typeof __DEV__ !== 'undefined' && __DEV__)
  || process.env.EXPO_PUBLIC_LOCAL_DEMO_MODE === 'true';

function LanguageMenu() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [isChanging, setIsChanging] = useState(false);
  const current = normalizeLanguageCode(i18n.language);

  const handleSelect = useCallback(async (code) => {
    if (isChanging) return;
    setOpen(false);
    if (code === current) return;

    setIsChanging(true);
    try {
      await stopSpeaking();
      await changeAppLanguage(code);
    } catch (error) {
      console.error('Unable to change the app language.', error);
      Alert.alert(
        'Language change failed',
        'भाषा बदलने में समस्या हुई। कृपया फिर से प्रयास करें। (Please try again.)'
      );
    } finally {
      setIsChanging(false);
    }
  }, [current, isChanging]);

  return (
    <View>
      <TouchableOpacity
        accessibilityLabel={t('nav.language_label')}
        onPress={() => setOpen(true)}
        disabled={isChanging}
        style={styles.headerLangBtn}
      >
        <Languages size={18} color={colors.primary} strokeWidth={2.4} />
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.headerLangText}>
          {LANGUAGE_OPTIONS.find((l) => l.code === current)?.label || 'हिन्दी'}
        </Text>
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={[
          styles.modalBackdrop,
          {
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: Math.max(16, insets.bottom + 8)
          }
        ]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={t('common.close', { defaultValue: 'Close language menu' })}
            onPress={() => setOpen(false)}
          />
          <View style={[styles.modalSheet, { maxWidth: Math.min(420, width - 32), maxHeight: height - insets.top - insets.bottom - 32 }]}>
            <Text style={styles.modalTitle}>{t('onboarding.select_lang_title')}</Text>
            <Text style={styles.modalSub}>{t('onboarding.select_lang_desc')}</Text>
            <ScrollView
              style={styles.languageOptions}
              contentContainerStyle={styles.languageOptionsContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = lang.code === current;
                return (
                  <TouchableOpacity
                    key={lang.code}
                    onPress={() => handleSelect(lang.code)}
                    disabled={isChanging}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: isChanging }}
                    style={[styles.langOption, active && styles.langOptionActive]}
                  >
                    <View style={styles.languageLabels}>
                      <Text style={[styles.langLabel, active && styles.langLabelActive]}>
                        {lang.nativeLabel || lang.label}
                      </Text>
                      <Text style={styles.langEnglish}>{lang.englishName}</Text>
                    </View>
                    {active ? <Check size={18} color={colors.primary} strokeWidth={3} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function RootNavigator() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 10 : 16);
  const [access, setAccess] = useState('checking');

  useEffect(() => {
    let active = true;
    if (LOCAL_DEMO_BUILD) {
      const enterLocalDemo = async () => {
        try {
          await clearSharedGroupAuthorization();
        } catch (error) {
          console.error('Unable to clear the previous cloud session for local demo mode.', error);
        }
        if (active) {
          setMobileLocalDemoMode(true);
          setAccess('demo');
        }
      };
      enterLocalDemo();
      return () => {
        active = false;
      };
    }

    hasSharedGroupAuthorization()
      .then(async (authorized) => {
        if (!active) return;
        if (!authorized) {
          setAccess('join');
          return;
        }
        const context = await getMemberAccessContext();
        if (!active) return;
        if (context.isMember && !context.selfMember) {
          await clearUnverifiedMemberCache();
          await clearSharedGroupAuthorization();
          if (active) setAccess('join');
          return;
        }
        setAccess('authorized');
      })
      .catch((error) => {
        console.error('Unable to restore SHG access.', error);
        if (active) setAccess('join');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (access !== 'authorized') return undefined;
    let active = true;
    const sync = async () => {
      try {
        const result = await syncMobileWithCloud();
        if (active && result.unauthorized) setAccess('join');
      } catch (error) {
        console.warn('Foreground sync failed.', error.message);
      }
    };
    const stopRealtime = startMobileRealtimeSync(() => {
      if (active) setAccess('join');
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => {
      active = false;
      stopRealtime();
      appStateSubscription.remove();
    };
  }, [access]);

  const handleLogout = useCallback(async () => {
    try {
      await clearSharedGroupAuthorization();
    } catch (error) {
      console.warn('Logout error:', error);
    } finally {
      setAccess('join');
    }
  }, []);

  const confirmLogout = useCallback(() => {
    Alert.alert(
      t('auth.logout_title', { defaultValue: 'Log out?' }),
      t('auth.logout_confirm', {
        defaultValue: 'You will stay signed in unless you log out. Log out of this SHG?'
      }),
      [
        { text: t('common.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
        {
          text: t('auth.logout', { defaultValue: 'Logout' }),
          style: 'destructive',
          onPress: handleLogout
        }
      ]
    );
  }, [handleLogout, t]);

  if (access === 'checking') {
    return (
      <View style={styles.accessLoading}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.accessLoadingText}>सखीनिधि</Text>
      </View>
    );
  }
  if (access === 'join') {
    return <JoinGroupScreen onJoined={() => setAccess('authorized')} />;
  }

  return (
    <NavigationContainer>
      <Tab.Navigator
        detachInactiveScreens={true}
        screenOptions={{
          lazy: true,
          animation: 'none',
          headerStyle: { backgroundColor: colors.surface, elevation: 1, shadowOpacity: 0.05 },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '900', color: colors.primary, fontSize: 17 },
          headerRight: () => (
            <View style={styles.headerActions}>
              {access === 'demo' ? <Text style={styles.demoBadge}>LOCAL DEMO · OFFLINE</Text> : null}
              <LanguageMenu />
              {!LOCAL_DEMO_BUILD && access === 'authorized' ? (
                <TouchableOpacity
                  accessibilityLabel={t('auth.logout', { defaultValue: 'Logout' })}
                  onPress={confirmLogout}
                  style={styles.logoutBtn}
                >
                  <LogOut size={16} color="#B91C1C" strokeWidth={2.4} />
                </TouchableOpacity>
              ) : null}
            </View>
          ),
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            height: 60 + bottomInset,
            paddingBottom: bottomInset,
            paddingTop: 8,
            elevation: 8,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.05,
            shadowRadius: 8
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: { fontWeight: '800', fontSize: 10 },
          tabBarHideOnKeyboard: true
        }}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeScreen}
          options={{
            title: t('app_name'),
            headerLeft: () => (
              <Image
                source={require('../../assets/icon.png')}
                style={{ width: 30, height: 30, marginLeft: 16, borderRadius: 15 }}
              />
            ),
            tabBarLabel: t('nav.home'),
            tabBarIcon: ({ color, size }) => <Home size={size} color={color} strokeWidth={2.4} />
          }}
        />
        <Tab.Screen
          name="MeetingTab"
          component={MeetingScreen}
          options={{
            title: t('home.weekly_meeting'),
            tabBarLabel: t('nav.meeting'),
            tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} strokeWidth={2.4} />
          }}
        />
        <Tab.Screen
          name="LoansTab"
          component={LoansScreen}
          options={{
            title: t('loans.new_loan'),
            tabBarLabel: t('nav.loans'),
            tabBarIcon: ({ color, size }) => <HandCoins size={size} color={color} strokeWidth={2.4} />
          }}
        />
        <Tab.Screen
          name="CkycTab"
          component={CkycScreen}
          options={{
            title: t('ckyc.title'),
            tabBarLabel: t('nav.ckyc'),
            tabBarIcon: ({ color, size }) => <UserCheck size={size} color={color} strokeWidth={2.4} />
          }}
        />
        <Tab.Screen
          name="ReportsTab"
          component={ReportsScreen}
          options={{
            title: t('reports.title'),
            tabBarLabel: t('nav.reports'),
            tabBarIcon: ({ color, size }) => <FileText size={size} color={color} strokeWidth={2.4} />
          }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  accessLoading: { flex: 1, backgroundColor: '#FFF9F0', alignItems: 'center', justifyContent: 'center', gap: 12 },
  accessLoadingText: { color: colors.primary, fontSize: 16, fontWeight: '900' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  demoBadge: { color: '#92400E', backgroundColor: '#FEF3C7', fontSize: 8, fontWeight: '900', paddingHorizontal: 5, paddingVertical: 4, borderRadius: 8 },
  headerLangBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.primarySurface,
    maxWidth: 170
  },
  headerLangText: { fontSize: 12, fontWeight: '800', color: colors.primary, flexShrink: 1, maxWidth: 125 },
  logoutBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    width: '100%',
    maxWidth: 420,
    flexShrink: 1,
    overflow: 'hidden'
  },
  modalTitle: { fontSize: 17, fontWeight: '900', color: '#0F172A' },
  modalSub: { fontSize: 12, color: '#64748B', fontWeight: '600', marginTop: 4, marginBottom: 14 },
  languageOptions: { flexShrink: 1 },
  languageOptionsContent: { paddingBottom: 2 },
  languageLabels: { flex: 1, minWidth: 0 },
  langOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 8
  },
  langOptionActive: { borderColor: colors.primary, backgroundColor: colors.primarySurface },
  langLabel: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  langLabelActive: { color: colors.primary },
  langEnglish: { fontSize: 11, color: '#64748B', fontWeight: '600', marginTop: 1 }
});

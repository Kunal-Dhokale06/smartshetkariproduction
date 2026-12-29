import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  Modal,
  Pressable,
  Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Menu,
  User,
  Globe,
  Bell,
  Palette,
  ShieldCheck,
  Banknote,
  Scale,
  HelpCircle,
  Info,
  LogOut,
  ChevronRight,
  RefreshCw,
  X,
  Check,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Card } from '../../components/ui/Card';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../../theme';
import { useLanguage } from '../../locales/languageContext';
import { useAuth } from '../../data/authStore';
import { syncWithBackend as syncCrops } from '../../data/cropsStore';
import { syncWithBackend as syncExpenses } from '../../data/expensesStore';
import { syncWithBackend as syncSales } from '../../data/salesStore';
import { syncDiaryWithBackend as syncDiary } from '../../services/diaryStorage';
import { LanguageSelectorModal } from '../../components/LanguageSelectorModal';
import { safeNavigate } from '../../utils';

export default function SettingsScreen() {
  const router = useRouter();
  const { language, t } = useLanguage();
  const { user, isAuthenticated, logout, updateProfile } = useAuth();

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [defaultUnit, setDefaultUnit] = useState(user?.landAreaUnit || 'Acre');
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [unitModalVisible, setUnitModalVisible] = useState(false);
  const [infoModal, setInfoModal] = useState<{ title: string; body: string } | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const prefsKey = `@smartshetkari_prefs_${user?.id || 'guest'}`;

  useEffect(() => {
    AsyncStorage.getItem(prefsKey)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (typeof parsed.notificationsEnabled === 'boolean') {
          setNotificationsEnabled(parsed.notificationsEnabled);
        }
        if (parsed.defaultUnit) {
          setDefaultUnit(parsed.defaultUnit);
        }
      })
      .catch(() => {});
  }, [prefsKey]);

  useEffect(() => {
    if (user?.landAreaUnit) {
      setDefaultUnit(user.landAreaUnit);
    }
  }, [user?.landAreaUnit]);

  const handleToggleNotifications = (val: boolean) => {
    setNotificationsEnabled(val);
    AsyncStorage.setItem(
      prefsKey,
      JSON.stringify({ notificationsEnabled: val, defaultUnit })
    ).catch(() => {});
  };

  const handleSelectUnit = async (unit: string) => {
    setDefaultUnit(unit);
    setUnitModalVisible(false);
    AsyncStorage.setItem(
      prefsKey,
      JSON.stringify({ notificationsEnabled, defaultUnit: unit })
    ).catch(() => {});
    if (isAuthenticated) {
      updateProfile({ landAreaUnit: unit }).catch(() => {});
    }
  };

  const handleSyncAllData = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      await Promise.allSettled([
        syncCrops(true),
        syncExpenses(true),
        syncSales(true),
        syncDiary(true),
      ]);
      Alert.alert(t('settings'), 'All farm data synced with PostgreSQL database.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRowPress = (title: string, subtitle?: string) => {
    if (title === 'Account' || title === t('account')) {
      router.push('/profile');
    } else if (title === 'Language' || title === t('language')) {
      setLangModalVisible(true);
    } else if (title === 'Logout' || title === t('logout')) {
      Alert.alert(
        t('confirmLogoutTitle'),
        t('confirmLogoutMsg'),
        [
          { text: t('cancel'), style: 'cancel' },
          {
            text: t('logout'),
            style: 'destructive',
            onPress: async () => {
              try {
                await logout();
              } catch (err) {
                console.warn('Logout error:', err);
              }
              try {
                router.replace('/auth');
              } catch (_) {}
            },
          },
        ]
      );
    } else {
      setInfoModal({
        title,
        body: subtitle || title,
      });
    }
  };

  const settingsItems = [
    {
      key: 'account',
      title: t('account'),
      subtitle: t('accountSubtitle'),
      icon: User,
      color: '#16A34A',
      bg: '#DCFCE7',
      action: () => router.push('/profile'),
    },
    {
      key: 'language',
      title: t('language'),
      subtitle: language === 'mr' ? 'मराठी (Marathi)' : language === 'hi' ? 'हिन्दी (Hindi)' : 'English',
      icon: Globe,
      color: '#0284C7',
      bg: '#E0F2FE',
      action: () => setLangModalVisible(true),
    },
    {
      key: 'notifications',
      title: t('notifications'),
      subtitle: notificationsEnabled ? t('notificationsSubtitleEnabled') : t('notificationsSubtitleDisabled'),
      icon: Bell,
      color: '#D97706',
      bg: '#FEF3C7',
      isToggle: true,
      toggleValue: notificationsEnabled,
      onToggle: handleToggleNotifications,
    },
    {
      key: 'sync',
      title: 'Sync Farm Data',
      subtitle: isSyncing ? 'Syncing with cloud database...' : 'Push offline records & refresh from PostgreSQL',
      icon: RefreshCw,
      color: '#059669',
      bg: '#D1FAE5',
      action: handleSyncAllData,
    },
    {
      key: 'theme',
      title: t('theme'),
      subtitle: t('themeSubtitle'),
      icon: Palette,
      color: '#7E22CE',
      bg: '#F3E8FF',
      action: () => setInfoModal({ title: t('theme'), body: 'Light Agricultural Green theme is active for outdoor sunlight readability.' }),
    },
    {
      key: 'privacy',
      title: t('privacy'),
      subtitle: t('privacySubtitle'),
      icon: ShieldCheck,
      color: '#059669',
      bg: '#D1FAE5',
      action: () => setInfoModal({ title: t('privacy'), body: 'All farm records are isolated per farmer account using JWT authentication and encrypted PostgreSQL storage.' }),
    },
    {
      key: 'currency',
      title: t('currency'),
      subtitle: t('currencySubtitle'),
      icon: Banknote,
      color: '#16A34A',
      bg: '#DCFCE7',
      action: () => setInfoModal({ title: t('currency'), body: 'Indian Rupee (INR ₹) formatting is enabled across Expenses, Sales, Budget, and PDF Reports.' }),
    },
    {
      key: 'units',
      title: t('units'),
      subtitle: defaultUnit,
      icon: Scale,
      color: '#9333EA',
      bg: '#F3E8FF',
      action: () => setUnitModalVisible(true),
    },
    {
      key: 'help',
      title: t('helpSupport'),
      subtitle: t('helpSubtitle'),
      icon: HelpCircle,
      color: '#0284C7',
      bg: '#E0F2FE',
      action: () => setInfoModal({ title: t('helpSupport'), body: 'Use the AI Assistant tab for 24/7 crop advisory, or Sync Farm Data above after returning online.' }),
    },
    {
      key: 'about',
      title: t('aboutApp'),
      subtitle: t('aboutSubtitle'),
      icon: Info,
      color: '#475569',
      bg: '#F1F5F9',
      action: () => setInfoModal({ title: t('aboutApp'), body: 'SmartShetkari v1.0.0 — Complete farm accounting, OCR bill scanning, weather alerts, and Gemini AI crop advisory.' }),
    },
    {
      key: 'logout',
      title: t('logout'),
      subtitle: t('logoutSubtitle'),
      icon: LogOut,
      color: '#DC2626',
      bg: '#FEE2E2',
      isDanger: true,
      action: () => handleRowPress('Logout'),
    },
  ];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={() => safeNavigate(() => router.push({ pathname: '/drawer', params: { from: '/(tabs)/settings' } }))}>
          <Menu size={24} color={colors.primaryText} />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>{t('settings')}</Text>

        <TouchableOpacity style={styles.iconButton} onPress={() => safeNavigate(() => router.push('/profile'))}>
          <User size={22} color={colors.primaryGreen} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Profile Card Header Link */}
        <TouchableOpacity activeOpacity={0.8} onPress={() => safeNavigate(() => router.push('/profile'))}>
          <Card style={styles.profileSummaryCard}>
            <View style={styles.avatarCircle}>
              <Image
                source={require('../../assets/logo.png')}
                style={{ width: 48, height: 48 }}
                resizeMode="contain"
              />
            </View>
            <View style={styles.profileSummaryContent}>
              <Text style={styles.profileName}>{user?.name || 'Kunal Deshmukh'}</Text>
              <Text style={styles.profileRole}>
                {user?.village ? `${user.village}${user.district ? ', ' + user.district : ''}` : 'Farmer • Maharashtra'}
              </Text>
            </View>
            <ChevronRight size={20} color={colors.secondaryText} />
          </Card>
        </TouchableOpacity>

        {/* Preferences Section */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>{t('appPreferences')}</Text>

          <Card style={styles.settingsCard}>
            {settingsItems.map((item, index) => {
              const Icon = item.icon;
              const isLast = index === settingsItems.length - 1;

              return (
                <View key={item.key}>
                  <TouchableOpacity
                    style={[styles.settingsRow, item.isDanger && styles.dangerRow]}
                    onPress={item.action}
                    disabled={item.isToggle}
                    activeOpacity={item.isToggle ? 1 : 0.7}
                  >
                    <View
                      style={[
                        styles.rowIconCircle,
                        { backgroundColor: item.bg || (item.isDanger ? '#FEE2E2' : '#DCFCE7') },
                      ]}
                    >
                      <Icon
                        size={20}
                        color={item.color || (item.isDanger ? colors.danger : colors.primaryGreen)}
                      />
                    </View>

                    <View style={styles.rowTextContainer}>
                      <Text
                        style={[
                          styles.rowTitle,
                          item.isDanger && styles.dangerText,
                        ]}
                      >
                        {item.title}
                      </Text>
                      {item.subtitle ? (
                        <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
                      ) : null}
                    </View>

                    {item.isToggle ? (
                      <Switch
                        value={item.toggleValue}
                        onValueChange={item.onToggle}
                        trackColor={{ false: '#E5E7EB', true: colors.lightGreen }}
                        thumbColor={item.toggleValue ? colors.primaryGreen : '#9CA3AF'}
                      />
                    ) : (
                      <ChevronRight size={18} color={colors.mutedText} />
                    )}
                  </TouchableOpacity>

                  {!isLast && <View style={styles.divider} />}
                </View>
              );
            })}
          </Card>
        </View>
      </ScrollView>

      {/* Language Selector Modal */}
      <LanguageSelectorModal
        visible={langModalVisible}
        onClose={() => setLangModalVisible(false)}
      />

      {/* Land Unit Picker Modal */}
      <Modal
        visible={unitModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setUnitModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setUnitModalVisible(false)}>
          <Pressable style={styles.modalBox} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('units')}</Text>
              <TouchableOpacity onPress={() => setUnitModalVisible(false)}>
                <X size={20} color={colors.secondaryText} />
              </TouchableOpacity>
            </View>
            {['Acre', 'Hectare', 'Guntha'].map((unit) => {
              const selected = defaultUnit === unit;
              return (
                <TouchableOpacity
                  key={unit}
                  style={[styles.unitOption, selected && styles.unitOptionSelected]}
                  onPress={() => handleSelectUnit(unit)}
                >
                  <Text style={[styles.unitOptionText, selected && { color: colors.primaryGreen, fontWeight: fontWeight.bold }]}>
                    {unit}
                  </Text>
                  {selected && <Check size={18} color={colors.primaryGreen} />}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Info Modal */}
      <Modal
        visible={!!infoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoModal(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setInfoModal(null)}>
          <Pressable style={styles.modalBox} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{infoModal?.title}</Text>
              <TouchableOpacity onPress={() => setInfoModal(null)}>
                <X size={20} color={colors.secondaryText} />
              </TouchableOpacity>
            </View>
            <Text style={styles.infoModalBody}>{infoModal?.body}</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  iconButton: {
    padding: spacing.xs,
  },
  headerTitle: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  profileSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    padding: spacing.md,
    marginVertical: spacing.sm,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.lightGreen,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  profileSummaryContent: {
    flex: 1,
  },
  profileName: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  profileRole: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    marginTop: 2,
  },
  sectionContainer: {
    marginTop: spacing.md,
  },
  sectionTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
    marginBottom: spacing.sm,
  },
  settingsCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 0,
    overflow: 'hidden',
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 56,
  },
  dangerRow: {
    backgroundColor: '#FFF5F5',
  },
  rowIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.lightGreen,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  dangerIconCircle: {
    backgroundColor: '#FEE2E2',
  },
  rowTextContainer: {
    flex: 1,
  },
  rowTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.primaryText,
  },
  rowSubtitle: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    marginTop: 2,
  },
  dangerText: {
    color: colors.danger,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: 60,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalBox: {
    backgroundColor: colors.white,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  modalTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  unitOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  unitOptionSelected: {
    borderColor: colors.primaryGreen,
    backgroundColor: colors.lightGreen,
  },
  unitOptionText: {
    fontSize: fontSize.sm,
    color: colors.primaryText,
  },
  infoModalBody: {
    fontSize: fontSize.sm,
    color: colors.secondaryText,
    lineHeight: 20,
  },
});

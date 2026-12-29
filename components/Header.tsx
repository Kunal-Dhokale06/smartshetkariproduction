import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, Pressable, Image } from 'react-native';
import { Menu, Bell, X, CheckCheck } from 'lucide-react-native';
import { useRouter, usePathname } from 'expo-router';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../theme';
import { useLanguage } from '../locales/languageContext';
import { useAuth } from '../data/authStore';
import { api } from '../services/api';

import { safeNavigate } from '../utils';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  showUserGreeting?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showUserGreeting = false,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const { t, language } = useLanguage();
  const { user, isAuthenticated } = useAuth();
  const [notifVisible, setNotifVisible] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(() => {
    if (!isAuthenticated) return;
    api
      .getNotifications()
      .then((res) => {
        setNotifications(res.items || []);
        setUnreadCount(res.unreadCount || 0);
      })
      .catch(() => {});
  }, [isAuthenticated]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    api.markNotificationRead(id).catch(() => {});
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    api.markAllNotificationsRead().catch(() => {});
  };

  const farmerName = user?.name ? user.name.split(' ')[0] : 'Farmer';

  const handleOpenDrawer = () => {
    safeNavigate(() => router.push({ pathname: '/drawer', params: { from: pathname } }));
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        onPress={handleOpenDrawer}
        style={styles.iconButton}
        accessibilityLabel="Open menu"
      >
        <Menu size={24} color={colors.primaryText} />
      </TouchableOpacity>

      <View style={styles.centerContainer}>
        {showUserGreeting ? (
          <>
            <Text style={styles.greetingTitle} numberOfLines={1}>
              {language === 'mr' ? `नमस्ते, ${farmerName}!` : language === 'hi' ? `नमस्ते, ${farmerName}!` : `Namaste, ${farmerName}!`} 👋
            </Text>
            <Text style={styles.greetingSubtitle} numberOfLines={1}>
              {user?.village ? `${user.village}${user.district ? ', ' + user.district : ''}` : t('subGreeting')}
            </Text>
          </>
        ) : (
          title && <Text style={styles.titleText} numberOfLines={1}>{title}</Text>
        )}
      </View>

      <View style={styles.actionsContainer}>
        <TouchableOpacity
          style={styles.iconButton}
          accessibilityLabel="Notifications"
          onPress={() => {
            loadNotifications();
            setNotifVisible(true);
          }}
        >
          <Bell size={22} color={colors.primaryText} />
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.avatarButton} onPress={handleOpenDrawer}>
          <View style={styles.avatarCircle}>
            <Image
              source={require('../assets/logo.png')}
              style={styles.avatarLogo}
              resizeMode="contain"
            />
          </View>
        </TouchableOpacity>
      </View>

      <Modal
        visible={notifVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNotifVisible(false)}
      >
        <Pressable style={styles.notifBackdrop} onPress={() => setNotifVisible(false)}>
          <Pressable style={styles.notifBox} onPress={() => {}}>
            <View style={styles.notifHeader}>
              <Text style={styles.notifTitle}>{t('notifications')}</Text>
              <View style={styles.notifHeaderActions}>
                {unreadCount > 0 && (
                  <TouchableOpacity onPress={handleMarkAllRead} style={styles.markAllBtn}>
                    <CheckCheck size={16} color={colors.primaryGreen} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setNotifVisible(false)}>
                  <X size={20} color={colors.secondaryText} />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView style={styles.notifList}>
              {notifications.length === 0 ? (
                <Text style={styles.notifEmpty}>
                  {language === 'mr'
                    ? 'सध्या कोणतीही नवीन सूचना नाही.'
                    : language === 'hi'
                    ? 'अभी कोई नई सूचना नहीं है।'
                    : 'No notifications yet.'}
                </Text>
              ) : (
                notifications.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.notifItem, !item.isRead && styles.notifItemUnread]}
                    onPress={() => !item.isRead && handleMarkRead(item.id)}
                  >
                    <Text style={styles.notifItemTitle}>{item.title}</Text>
                    <Text style={styles.notifItemMsg}>{item.message}</Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.background,
  },
  iconButton: {
    padding: spacing.xs,
    position: 'relative',
  },
  centerContainer: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
  greetingTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  greetingSubtitle: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    marginTop: 2,
  },
  titleText: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  actionsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: colors.danger,
    borderRadius: borderRadius.full,
    width: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: fontWeight.bold,
  },
  avatarButton: {
    marginLeft: spacing.xs,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarLogo: {
    width: 32,
    height: 32,
  },
  notifBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  notifBox: {
    backgroundColor: colors.white,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    maxHeight: '75%',
  },
  notifHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  notifTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  notifHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  markAllBtn: {
    padding: 4,
  },
  notifList: {
    maxHeight: 360,
  },
  notifEmpty: {
    textAlign: 'center',
    color: colors.secondaryText,
    fontSize: fontSize.sm,
    paddingVertical: spacing.xl,
  },
  notifItem: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    backgroundColor: colors.white,
  },
  notifItemUnread: {
    backgroundColor: colors.lightGreen,
    borderColor: colors.primaryGreen,
  },
  notifItemTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  notifItemMsg: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    marginTop: 4,
  },
});

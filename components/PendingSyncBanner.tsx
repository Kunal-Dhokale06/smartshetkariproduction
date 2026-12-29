import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { CloudOff, RefreshCw } from 'lucide-react-native';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../theme';
import { flushAllPendingSync } from '../data/syncUtils';

export const PendingSyncBadge: React.FC<{ status?: 'pending' | 'failed' }> = ({
  status = 'pending',
}) => {
  const isFailed = status === 'failed';
  return (
    <View style={[styles.badge, isFailed && styles.failedBadge]}>
      <CloudOff size={12} color={isFailed ? '#DC2626' : '#B45309'} />
      <Text style={[styles.badgeText, isFailed && styles.failedBadgeText]}>
        {isFailed ? 'Sync Failed' : 'Pending Sync'}
      </Text>
    </View>
  );
};

interface PendingSyncBannerProps {
  pendingCount: number;
  onSyncComplete?: () => void;
}

/** Displays a visible banner when local records have not yet synced to Neon PostgreSQL. */
export const PendingSyncBanner: React.FC<PendingSyncBannerProps> = ({
  pendingCount,
  onSyncComplete,
}) => {
  const [syncing, setSyncing] = useState(false);

  if (pendingCount <= 0) return null;

  const handleSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await flushAllPendingSync(true);
      onSyncComplete?.();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <View style={styles.banner}>
      <View style={styles.leftRow}>
        <CloudOff size={16} color="#B45309" />
        <Text style={styles.bannerText} numberOfLines={2}>
          {pendingCount} {pendingCount === 1 ? 'record' : 'records'} pending cloud sync
        </Text>
      </View>

      <TouchableOpacity
        style={styles.syncBtn}
        onPress={handleSyncNow}
        activeOpacity={0.8}
        disabled={syncing}
      >
        {syncing ? (
          <ActivityIndicator size="small" color={colors.white} />
        ) : (
          <>
            <RefreshCw size={13} color={colors.white} />
            <Text style={styles.syncBtnText}>Sync Now</Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: fontWeight.bold,
    color: '#B45309',
  },
  failedBadge: {
    backgroundColor: '#FEE2E2',
    borderColor: '#EF4444',
  },
  failedBadgeText: {
    color: '#DC2626',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  leftRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bannerText: {
    flex: 1,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: '#92400E',
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#D97706',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
  },
  syncBtnText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.white,
  },
});

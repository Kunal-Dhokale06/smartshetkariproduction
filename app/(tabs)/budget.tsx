import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  Pressable,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Menu, ClipboardList, PieChart, Users, Sprout, Tractor, Package, Edit3, X,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Card } from '../../components/ui/Card';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../../theme';
import { formatCurrency, safeNavigate } from '../../utils';
import { useLanguage, TranslationKey } from '../../locales/languageContext';
import { useExpensesStore } from '../../data/expensesStore';
import { useAuth } from '../../data/authStore';
import { api } from '../../services/api';

type SeasonKey = 'KHARIF' | 'RABI' | 'ZAID' | 'YEAR_ROUND';

interface BudgetAllocations {
  totalBudget: number;
  fertilizerAlloc: number;
  seedsAlloc: number;
  laborAlloc: number;
  irrigationAlloc: number;
}

const DEFAULT_BUDGET: BudgetAllocations = {
  totalBudget: 60000,
  fertilizerAlloc: 25000,
  seedsAlloc: 12000,
  laborAlloc: 15000,
  irrigationAlloc: 8000,
};

export default function BudgetScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const { expenses, totalExpense } = useExpensesStore();
  const { user, isAuthenticated } = useAuth();

  const currentYear = new Date().getFullYear();
  const [season, setSeason] = useState<SeasonKey>('KHARIF');
  const [budget, setBudget] = useState<BudgetAllocations>(DEFAULT_BUDGET);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [draftTotal, setDraftTotal] = useState('60000');
  const [draftFert, setDraftFert] = useState('25000');
  const [draftSeeds, setDraftSeeds] = useState('12000');
  const [draftLabor, setDraftLabor] = useState('15000');
  const [draftIrrig, setDraftIrrig] = useState('8000');
  const [isSaving, setIsSaving] = useState(false);

  const storageKey = `@smartshetkari_budget_${user?.id || 'guest'}_${currentYear}_${season}`;

  const persistBudget = useCallback(
    async (next: BudgetAllocations) => {
      try {
        await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      if (isAuthenticated) {
        await api
          .saveBudget({
            season,
            year: currentYear,
            totalBudget: next.totalBudget,
            fertilizerAlloc: next.fertilizerAlloc,
            seedsAlloc: next.seedsAlloc,
            laborAlloc: next.laborAlloc,
            irrigationAlloc: next.irrigationAlloc,
          })
          .catch((err) => console.warn('[Budget] Backend save deferred:', err?.message || err));
      }
    },
    [storageKey, isAuthenticated, season, currentYear]
  );

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey)
      .then((cached) => {
        if (active && cached) {
          const parsed = JSON.parse(cached);
          setBudget({ ...DEFAULT_BUDGET, ...parsed });
        } else if (active) {
          setBudget(DEFAULT_BUDGET);
        }
      })
      .catch(() => {});

    if (isAuthenticated) {
      api
        .getBudgets({ year: currentYear, season })
        .then((list) => {
          if (!active || !Array.isArray(list) || list.length === 0) return;
          const b = list[0];
          const hydrated: BudgetAllocations = {
            totalBudget: Number(b.totalBudget) || DEFAULT_BUDGET.totalBudget,
            fertilizerAlloc: Number(b.fertilizerAlloc) || DEFAULT_BUDGET.fertilizerAlloc,
            seedsAlloc: Number(b.seedsAlloc) || DEFAULT_BUDGET.seedsAlloc,
            laborAlloc: Number(b.laborAlloc) || DEFAULT_BUDGET.laborAlloc,
            irrigationAlloc: Number(b.irrigationAlloc) || DEFAULT_BUDGET.irrigationAlloc,
          };
          setBudget(hydrated);
          AsyncStorage.setItem(storageKey, JSON.stringify(hydrated)).catch(() => {});
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [storageKey, isAuthenticated, currentYear, season]);

  const totalBudget = budget.totalBudget;

  const { fertilizerSpent, seedsSpent, laborSpent, irrigationSpent } = useMemo(() => {
    let f = 0;
    let s = 0;
    let l = 0;
    let i = 0;

    for (let idx = 0; idx < expenses.length; idx++) {
      const e = expenses[idx];
      const amt = Number(e.amount) || 0;
      if (e.category === 'Fertilizer' || e.category === 'Pesticide') {
        f += amt;
      } else if (e.category === 'Seeds') {
        s += amt;
      } else if (e.category === 'Labor') {
        l += amt;
      } else {
        i += amt;
      }
    }

    return {
      fertilizerSpent: f,
      seedsSpent: s,
      laborSpent: l,
      irrigationSpent: i,
    };
  }, [expenses]);

  const remaining = useMemo(
    () => Math.max(0, totalBudget - totalExpense),
    [totalBudget, totalExpense]
  );
  const spentPct = useMemo(
    () => Math.min(100, Math.round((totalExpense / totalBudget) * 100)),
    [totalExpense, totalBudget]
  );

  const budgetCategories = useMemo(
    () => [
      {
        id: 'b1',
        titleKey: 'fertilizersAndChemicals' as TranslationKey,
        allocated: Math.max(1, budget.fertilizerAlloc),
        spent: fertilizerSpent,
        icon: Package,
        color: '#EA580C',
        bgColor: '#FFEDD5',
      },
      {
        id: 'b2',
        titleKey: 'seedsAndSowing' as TranslationKey,
        allocated: Math.max(1, budget.seedsAlloc),
        spent: seedsSpent,
        icon: Sprout,
        color: '#16A34A',
        bgColor: '#DCFCE7',
      },
      {
        id: 'b3',
        titleKey: 'laborAndWages' as TranslationKey,
        allocated: Math.max(1, budget.laborAlloc),
        spent: laborSpent,
        icon: Users,
        color: '#EA580C',
        bgColor: '#FFEDD5',
      },
      {
        id: 'b4',
        titleKey: 'machineryAndIrrigation' as TranslationKey,
        allocated: Math.max(1, budget.irrigationAlloc),
        spent: irrigationSpent,
        icon: Tractor,
        color: '#0284C7',
        bgColor: '#E0F2FE',
      },
    ],
    [budget, fertilizerSpent, seedsSpent, laborSpent, irrigationSpent]
  );

  const handleAdjustBudget = (amount: number) => {
    const next = { ...budget, totalBudget: Math.max(5000, budget.totalBudget + amount) };
    setBudget(next);
    persistBudget(next);
  };

  const openEditModal = () => {
    setDraftTotal(String(budget.totalBudget));
    setDraftFert(String(budget.fertilizerAlloc));
    setDraftSeeds(String(budget.seedsAlloc));
    setDraftLabor(String(budget.laborAlloc));
    setDraftIrrig(String(budget.irrigationAlloc));
    setEditModalVisible(true);
  };

  const handleSaveModal = async () => {
    const next: BudgetAllocations = {
      totalBudget: Math.max(0, parseFloat(draftTotal) || 0),
      fertilizerAlloc: Math.max(0, parseFloat(draftFert) || 0),
      seedsAlloc: Math.max(0, parseFloat(draftSeeds) || 0),
      laborAlloc: Math.max(0, parseFloat(draftLabor) || 0),
      irrigationAlloc: Math.max(0, parseFloat(draftIrrig) || 0),
    };
    setIsSaving(true);
    try {
      setBudget(next);
      await persistBudget(next);
      setEditModalVisible(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={() => safeNavigate(() => router.push({ pathname: '/drawer', params: { from: '/(tabs)/budget' } }))}>
          <Menu size={24} color={colors.primaryText} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('budget')}</Text>
        <TouchableOpacity
          style={styles.iconButton}
          onPress={openEditModal}
        >
          <Edit3 size={22} color={colors.primaryGreen} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Season Selector */}
        <View style={styles.seasonRow}>
          {(['KHARIF', 'RABI', 'ZAID', 'YEAR_ROUND'] as SeasonKey[]).map((s) => (
            <TouchableOpacity
              key={s}
              style={[styles.seasonChip, season === s && styles.seasonChipActive]}
              onPress={() => setSeason(s)}
            >
              <Text style={[styles.seasonChipText, season === s && styles.seasonChipTextActive]}>
                {s === 'YEAR_ROUND' ? 'ANNUAL' : s}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Total Budget Summary Hero Card */}
        <Card style={styles.heroCard}>
          <View style={styles.heroHeaderRow}>
            <View style={styles.heroTextGroup}>
              <Text style={styles.heroLabel}>{season} {currentYear}</Text>
              <Text style={styles.heroAmount}>{formatCurrency(totalBudget)}</Text>
            </View>
            <View style={styles.heroIconCircle}>
              <PieChart size={24} color={colors.primaryGreen} />
            </View>
          </View>

          {/* Quick budget adjustment buttons */}
          <View style={styles.budgetAdjustRow}>
            <Text style={styles.adjustLabel}>{t('adjustBudget')}:</Text>
            <TouchableOpacity style={styles.adjustPill} onPress={() => handleAdjustBudget(-5000)}>
              <Text style={styles.adjustPillText}>- ₹5,000</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.adjustPill} onPress={() => handleAdjustBudget(5000)}>
              <Text style={styles.adjustPillText}>+ ₹5,000</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.adjustPill} onPress={() => handleAdjustBudget(10000)}>
              <Text style={styles.adjustPillText}>+ ₹10,000</Text>
            </TouchableOpacity>
          </View>

          {/* Spent Progress Bar */}
          <View style={styles.progressSection}>
            <View style={styles.progressTextRow}>
              <Text style={styles.progressLabel}>
                {t('spent')}: {formatCurrency(totalExpense)} ({spentPct}%)
              </Text>
              <Text style={styles.remainingLabel}>
                {t('left')}: {formatCurrency(remaining)}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${spentPct}%` as any }]} />
            </View>
          </View>
        </Card>

        {/* Category Budget Allocation List */}
        <View style={styles.sectionContainer}>
          <Text style={styles.sectionTitle}>{t('categoryAllocations')}</Text>

          <View style={styles.categoriesList}>
            {budgetCategories.map((cat) => {
              const Icon = cat.icon;
              const catPct = Math.min(100, Math.round((cat.spent / cat.allocated) * 100));
              const isOver = cat.spent > cat.allocated;
              const categoryTitle = t(cat.titleKey);

              return (
                <Card key={cat.id} style={styles.categoryCard}>
                  <View style={styles.catTopRow}>
                    <View style={[styles.catIconCircle, { backgroundColor: cat.bgColor }]}>
                      <Icon size={20} color={cat.color} />
                    </View>
                    <View style={styles.catInfo}>
                      <Text style={styles.catTitle}>{categoryTitle}</Text>
                      <Text style={styles.catMeta}>
                        {t('spent')}: {formatCurrency(cat.spent)} / {t('allocated')}: {formatCurrency(cat.allocated)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.catBadge,
                        { borderColor: isOver ? colors.danger : cat.color + '40' },
                        isOver && { backgroundColor: '#FEE2E2' },
                      ]}
                    >
                      <Text style={[styles.catBadgeText, { color: isOver ? colors.danger : cat.color }]}>
                        {catPct}%
                      </Text>
                    </View>
                  </View>

                  <View style={styles.catProgressTrack}>
                    <View
                      style={[
                        styles.catProgressFill,
                        {
                          width: `${catPct}%` as any,
                          backgroundColor: isOver ? colors.danger : cat.color,
                        },
                      ]}
                    />
                  </View>
                </Card>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Edit Budget Modal */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setEditModalVisible(false)}>
          <Pressable style={styles.modalBox} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('adjustBudget')} ({season})</Text>
              <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                <X size={20} color={colors.secondaryText} />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>{t('budget')} (₹)</Text>
            <TextInput style={styles.modalInput} keyboardType="numeric" value={draftTotal} onChangeText={setDraftTotal} />

            <Text style={styles.inputLabel}>{t('fertilizersAndChemicals')} (₹)</Text>
            <TextInput style={styles.modalInput} keyboardType="numeric" value={draftFert} onChangeText={setDraftFert} />

            <Text style={styles.inputLabel}>{t('seedsAndSowing')} (₹)</Text>
            <TextInput style={styles.modalInput} keyboardType="numeric" value={draftSeeds} onChangeText={setDraftSeeds} />

            <Text style={styles.inputLabel}>{t('laborAndWages')} (₹)</Text>
            <TextInput style={styles.modalInput} keyboardType="numeric" value={draftLabor} onChangeText={setDraftLabor} />

            <Text style={styles.inputLabel}>{t('machineryAndIrrigation')} (₹)</Text>
            <TextInput style={styles.modalInput} keyboardType="numeric" value={draftIrrig} onChangeText={setDraftIrrig} />

            <TouchableOpacity
              style={[styles.saveModalBtn, isSaving && { opacity: 0.7 }]}
              onPress={handleSaveModal}
              disabled={isSaving}
            >
              <Text style={styles.saveModalBtnText}>{isSaving ? '...' : t('save')}</Text>
            </TouchableOpacity>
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
  heroCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    padding: spacing.lg,
    marginVertical: spacing.sm,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroTextGroup: {
    flex: 1,
  },
  heroLabel: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    fontWeight: fontWeight.medium,
  },
  heroAmount: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
    marginTop: 2,
  },
  heroIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.lightGreen,
    justifyContent: 'center',
    alignItems: 'center',
  },
  budgetAdjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  adjustLabel: {
    fontSize: 11,
    color: colors.secondaryText,
  },
  adjustPill: {
    backgroundColor: colors.lightGreen,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: borderRadius.xs,
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  adjustPillText: {
    fontSize: 10,
    fontWeight: fontWeight.bold,
    color: colors.primaryGreen,
  },
  progressSection: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  progressLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.primaryGreen,
  },
  remainingLabel: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
  },
  progressTrack: {
    height: 10,
    backgroundColor: colors.background,
    borderRadius: borderRadius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primaryGreen,
    borderRadius: borderRadius.full,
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
  categoriesList: {
    gap: spacing.md,
  },
  categoryCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    padding: spacing.md,
  },
  catTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  catIconCircle: {
    width: 42,
    height: 42,
    borderRadius: borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  catInfo: {
    flex: 1,
  },
  catTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  catMeta: {
    fontSize: fontSize.xs - 1,
    color: colors.secondaryText,
    marginTop: 2,
  },
  catBadge: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: borderRadius.xs,
    borderWidth: 1,
  },
  catBadgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  catProgressTrack: {
    height: 6,
    backgroundColor: colors.background,
    borderRadius: borderRadius.full,
    overflow: 'hidden',
  },
  catProgressFill: {
    height: '100%',
    borderRadius: borderRadius.full,
  },
  seasonRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  seasonChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  seasonChipActive: {
    backgroundColor: colors.primaryGreen,
    borderColor: colors.primaryGreen,
  },
  seasonChipText: {
    fontSize: 11,
    fontWeight: fontWeight.bold,
    color: colors.secondaryText,
  },
  seasonChipTextActive: {
    color: colors.white,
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
  inputLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.secondaryText,
    marginTop: spacing.xs,
    marginBottom: 4,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.sm,
    color: colors.primaryText,
    backgroundColor: colors.background,
  },
  saveModalBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.primaryGreen,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  saveModalBtnText: {
    color: colors.white,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
});

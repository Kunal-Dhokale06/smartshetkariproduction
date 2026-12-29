import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../../theme';
import { PlotOption } from '../../utils/plotCalculations';
import { useLanguage } from '../../locales/languageContext';

interface PlotFilterBarProps {
  plots: PlotOption[];
  selectedPlotKey: string;
  onSelectPlot: (plotKey: string) => void;
}

export const PlotFilterBar: React.FC<PlotFilterBarProps> = ({
  plots,
  selectedPlotKey,
  onSelectPlot,
}) => {
  const { t } = useLanguage();

  if (plots.length === 0) return null;

  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <TouchableOpacity
          style={[styles.pill, selectedPlotKey === 'ALL' && styles.pillActive]}
          onPress={() => onSelectPlot('ALL')}
          activeOpacity={0.8}
        >
          <MapPin size={13} color={selectedPlotKey === 'ALL' ? colors.white : colors.primaryGreen} />
          <Text style={[styles.pillText, selectedPlotKey === 'ALL' && styles.pillTextActive]}>
            {t('allPlots')}
          </Text>
        </TouchableOpacity>

        {plots.map((plot) => {
          const isActive = selectedPlotKey === plot.plotKey;
          return (
            <TouchableOpacity
              key={plot.plotKey}
              style={[styles.pill, isActive && styles.pillActive]}
              onPress={() => onSelectPlot(plot.plotKey)}
              activeOpacity={0.8}
            >
              <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                {t('plot')} {plot.plotNo}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: spacing.xs,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xs + 2,
    paddingVertical: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: {
    backgroundColor: colors.primaryGreen,
    borderColor: colors.primaryGreen,
  },
  pillText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.secondaryText,
  },
  pillTextActive: {
    color: colors.white,
    fontWeight: fontWeight.bold,
  },
});

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Wrench } from 'lucide-react-native';
import { AppModal } from './ui/Modal';
import { PrimaryButton } from './ui/PrimaryButton';
import { colors, spacing, fontSize, fontWeight } from '../theme';

interface UnderDevelopmentModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
}

/** Shared modal displayed when opening a feature that is currently under development. */
export const UnderDevelopmentModal: React.FC<UnderDevelopmentModalProps> = ({
  visible,
  onClose,
  title = 'Coming Soon',
}) => {
  return (
    <AppModal visible={visible} onClose={onClose} title={title}>
      <View style={styles.content}>
        <View style={styles.iconCircle}>
          <Wrench size={28} color="#D97706" />
        </View>
        <Text style={styles.messageText}>This feature is under development.</Text>
        <PrimaryButton title="OK" onPress={onClose} fullWidth />
      </View>
    </AppModal>
  );
};

const styles = StyleSheet.create({
  content: {
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  messageText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.primaryText,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
});

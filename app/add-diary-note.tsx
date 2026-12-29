import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  BackHandler,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, BookOpen } from 'lucide-react-native';
import { AppHeader } from '../components/ui/AppHeader';
import { DateField } from '../components/ui/DateField';
import { CropDropdown } from '../components/ui/CropDropdown';
import { PrimaryButton } from '../components/ui/PrimaryButton';
import { SecondaryButton } from '../components/ui/SecondaryButton';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '../theme';
import { saveDiaryNote, getDiaryNotes } from '../services/diaryStorage';
import { useCropsStore } from '../data/cropsStore';
import { useLanguage } from '../locales/languageContext';

function getFormattedTodayDate(): string {
  const today = new Date();
  const day = today.getDate();
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const month = monthNames[today.getMonth()];
  const year = today.getFullYear();
  return `${day < 10 ? '0' + day : day} ${month} ${year}`;
}

export default function AddDiaryNoteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ noteId?: string }>();
  const { t } = useLanguage();
  const { crops } = useCropsStore();

  const [content, setContent] = useState('');
  const [crop, setCrop] = useState<string>(crops.length > 0 ? crops[0].name : '');
  const [date, setDate] = useState(getFormattedTodayDate());
  const [source, setSource] = useState<'voice' | 'text'>('text');

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/diary');
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      handleClose();
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (params.noteId) {
      getDiaryNotes().then((notes) => {
        const found = notes.find((n) => n.id === params.noteId);
        if (found) {
          setContent(found.content);
          setCrop(found.crop);
          setDate(found.date);
          setSource(found.source);
        }
      });
    }
  }, [params.noteId]);

  const handleSave = async () => {
    if (!content.trim()) {
      Alert.alert(t('validationError'), t('enterNoteError'));
      return;
    }

    await saveDiaryNote({
      id: params.noteId,
      content: content.trim(),
      crop,
      date: date.trim() || getFormattedTodayDate(),
      source,
    });

    handleClose();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <AppHeader
        title={params.noteId ? t('editDiaryNote') : t('addDiaryNote')}
        leftIcon={<X size={24} color={colors.primaryText} />}
        onLeftPress={handleClose}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.formHeader}>
            <View style={[styles.iconCircle, { backgroundColor: '#F3E8FF' }]}>
              <BookOpen size={32} color="#9333EA" />
            </View>
            <Text style={styles.formTitle}>
              {params.noteId ? t('editFarmNote') : t('recordActivity')}
            </Text>
            <Text style={styles.formSubtitle}>
              {t('logObservationsSubtitle')}
            </Text>
          </View>

          {/* Interactive Date Field Calendar Picker */}
          <DateField
            label={`${t('dateLabel')} *`}
            value={date}
            onChangeDate={setDate}
            helperText={t('dateCalendarHelper')}
          />

          {/* Crop Selector Dropdown */}
          <CropDropdown
            label={`${t('selectCrop')} *`}
            value={crop}
            onChange={setCrop}
            includeGeneral
          />

          {/* Note Description Input */}
          <Text style={styles.fieldLabel}>{t('noteDescription')} *</Text>

          {/* Multiline Text Area */}
          <View style={styles.textAreaWrapper}>
            <TextInput
              style={styles.textArea}
              placeholder={t('writeFarmingActivity')}
              placeholderTextColor={colors.mutedText}
              multiline
              numberOfLines={6}
              value={content}
              onChangeText={(text) => {
                setContent(text);
                if (source !== 'voice') setSource('text');
              }}
            />
          </View>

          {/* Action Buttons */}
          <View style={styles.actionsRow}>
            <SecondaryButton
              title={t('cancel')}
              onPress={handleClose}
              style={styles.actionCol}
            />
            <PrimaryButton
              title={t('save')}
              onPress={handleSave}
              style={styles.actionCol}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  formHeader: {
    alignItems: 'center',
    marginVertical: spacing.md,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.lightGreen,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  formTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
  },
  formSubtitle: {
    fontSize: fontSize.xs,
    color: colors.secondaryText,
    textAlign: 'center',
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    color: colors.primaryText,
    marginBottom: spacing.xs,
    marginTop: spacing.xs,
  },
  textAreaWrapper: {
    backgroundColor: colors.white,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 140,
  },
  textArea: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.primaryText,
    textAlignVertical: 'top',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  actionCol: {
    flex: 1,
  },
});

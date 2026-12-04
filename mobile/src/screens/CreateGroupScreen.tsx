import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import ResultView from '../components/Result/ResultView';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import AppInput from '../components/Input/AppInput';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { createGroupRequest, type Group } from '../api/groups';

type Props = NativeStackScreenProps<RootStackParamList, 'CreateGroup'>;

const PRESET_CATEGORIES = ['Civic', 'Climate', 'Safety', 'Heritage', 'Cleanliness'];

export default function CreateGroupScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Civic');
  const [loading, setLoading] = useState(false);
  const [createdGroup, setCreatedGroup] = useState<Group | null>(null);

  const handleCreate = async () => {
    if (!name.trim() || !description.trim()) {
      Alert.alert('Missing Details', 'Please enter a group name and description.');
      return;
    }

    try {
      setLoading(true);
      const newGroup = await createGroupRequest({
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || 'Civic',
      });
      setCreatedGroup(newGroup);
    } catch {
      Alert.alert('Error', 'Failed to create group.');
    } finally {
      setLoading(false);
    }
  };

  if (createdGroup) {
    return (
      <ResultView
        status="success"
        title="Group Created"
        description="Your community group is live and ready for neighborhood discussions."
        primaryAction={{
          label: 'Open Group',
          onPress: () =>
            navigation.replace('GroupDetails', { groupId: createdGroup._id }),
        }}
        secondaryAction={{
          label: 'Done',
          onPress: () => navigation.goBack(),
        }}
      />
    );
  }

  return (
    <Screen scrollable keyboardAvoiding padded>
      <Header
        title="Create Group"
        subtitle="Start a local civic or climate action group"
        onBackPress={() => navigation.goBack()}
      />

      <AppCard style={styles.card}>
        <AppInput
          label="Group Name"
          placeholder="e.g., Badlapur Clean Air Collective"
          value={name}
          onChangeText={setName}
        />

        <Text style={styles.chipLabel}>Category</Text>
        <View style={styles.chipsRow}>
          {PRESET_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <AppInput
          label="Custom Category (Optional)"
          placeholder="e.g., Civic, Heritage, Safety"
          value={category}
          onChangeText={setCategory}
        />

        <AppInput
          label="Description"
          placeholder="What will members coordinate or monitor together?"
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={4}
        />

        <AppButton
          label="Create Community Group"
          onPress={handleCreate}
          loading={loading}
          disabled={loading || !name.trim() || !description.trim()}
        />
      </AppCard>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    card: {
      marginTop: theme.spacing.md,
      padding: theme.spacing.lg,
    },
    chipLabel: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginBottom: 8,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: theme.spacing.md,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    chipActive: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    chipText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
    },
    chipTextActive: {
      color: theme.colors.primary,
      fontWeight: theme.typography.fontWeights.bold,
    },
  });

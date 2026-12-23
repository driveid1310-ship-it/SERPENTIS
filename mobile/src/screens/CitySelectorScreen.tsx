import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getApiErrorMessage } from '../config/axios';
import { listLocationsRequest } from '../api/environment';
import type { CityCatalogItem } from '../types/environment';

type Props = NativeStackScreenProps<RootStackParamList, 'CitySelector'>;

export default function CitySelectorScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity, setSelectedCity } = useCity();

  const [query, setQuery] = useState('');
  const [stage, setStage] = useState<'all' | 'pilot' | 'state' | 'national'>('all');
  const [cities, setCities] = useState<CityCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listLocationsRequest({
        stage: stage === 'all' ? undefined : stage,
        q: query.trim() || undefined,
      });
      if (res.success && 'data' in res) {
        setCities(res.data.cities);
      } else {
        setError('Unable to load city directory right now.');
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load supported cities.'));
    } finally {
      setLoading(false);
    }
  }, [query, stage]);

  useEffect(() => {
    fetchCities();
  }, [fetchCities]);

  const handleSelect = async (item: CityCatalogItem) => {
    await setSelectedCity({
      slug: item.slug,
      name: item.name,
      city: item.city,
      district: item.district,
      state: item.state,
      locality: item.locality,
      latitude: item.latitude,
      longitude: item.longitude,
    });
    navigation.goBack();
  };

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="Select City / Region"
        subtitle="India → State → District → City → Locality"
        onBackPress={() => navigation.goBack()}
      />

      <View style={styles.contentWrap}>
        <AppInput
          placeholder="Search city, district, or state..."
          value={query}
          onChangeText={setQuery}
          leftIcon={<AppIcon name="search" size="sm" color={theme.colors.textTertiary} />}
        />

        <View style={styles.tabsRow}>
          {(['all', 'pilot', 'state', 'national'] as const).map((s) => (
            <ChoiceChip
              key={s}
              label={
                s === 'all'
                  ? 'All India'
                  : s === 'pilot'
                    ? 'Badlapur Pilot'
                    : s === 'state'
                      ? 'Maharashtra'
                      : 'Pan-India'
              }
              selected={stage === s}
              onPress={() => setStage(s)}
              size="sm"
            />
          ))}
        </View>

        {loading ? (
          <SkeletonList count={4} />
        ) : error ? (
          <ErrorState
            title="Couldn't load cities"
            message={error}
            onRetry={fetchCities}
          />
        ) : cities.length === 0 ? (
          <EmptyState
            icon="map-pin"
            title="No matching cities found"
            description="Try a different city, district, or state name, or reset the rollout stage filter."
            actionLabel="Reset Filters"
            onActionPress={() => {
              setQuery('');
              setStage('all');
            }}
          />
        ) : (
          <View style={styles.listWrap}>
            {cities.map((c) => {
              const isSelected = c.slug === selectedCity.slug;
              return (
                <AppCard
                  key={c.slug}
                  onPress={() => handleSelect(c)}
                  style={[styles.cityCard, isSelected && styles.cityCardSelected]}
                >
                  <View style={styles.cityHeader}>
                    <View style={styles.cityTextWrap}>
                      <View style={styles.cityTitleRow}>
                        <Text style={styles.cityName}>{c.name}</Text>
                        {isSelected ? (
                          <AppIcon name="check-circle" size="sm" color={theme.colors.primary} />
                        ) : null}
                      </View>
                      <Text style={styles.cityHierarchy}>
                        {c.locality} • {c.district} Dist., {c.state}
                      </Text>
                    </View>
                    <StatusBadge
                      label={c.expansionStage.toUpperCase()}
                      tone={c.expansionStage === 'pilot' ? 'primary' : 'info'}
                    />
                  </View>

                  <View style={styles.coverageRow}>
                    <StatusBadge label="Weather" tone="success" icon="check" />
                    <StatusBadge label="Modeled AQI" tone="success" icon="check" />
                    <StatusBadge
                      label={c.coverage.airQualityStations ? 'Stations' : 'Modeled Fallback'}
                      tone={c.coverage.airQualityStations ? 'primary' : 'neutral'}
                      icon={c.coverage.airQualityStations ? 'check' : 'info'}
                    />
                  </View>
                </AppCard>
              );
            })}
          </View>
        )}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    tabsRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: theme.spacing.md,
      flexWrap: 'wrap',
    },
    listWrap: {
      gap: theme.spacing.sm,
      paddingBottom: theme.spacing.xl,
    },
    cityCard: {
      padding: theme.spacing.md,
    },
    cityCardSelected: {
      borderWidth: 1.5,
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primarySoft,
    },
    cityHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: theme.spacing.sm,
    },
    cityTextWrap: {
      flex: 1,
    },
    cityTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    cityName: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    cityHierarchy: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    coverageRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: theme.spacing.sm,
    },
  });

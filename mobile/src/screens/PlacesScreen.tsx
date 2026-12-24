import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import { ButtonGroup } from '../components/Button/ButtonGroup';
import AppInput from '../components/Input/AppInput';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppIcon from '../components/Icon/AppIcon';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { usePlaces } from '../hooks/usePlaces';
import { useLocation } from '../hooks/useLocation';
import {
  SERVICE_CATEGORY_OPTIONS,
  type ServiceCategory,
} from '../types/publicService';

type PlacesScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'Places'
>;

interface PlacesScreenProps {
  navigation: PlacesScreenNavigationProp;
}

const CATEGORY_LABEL_BY_KEY: Record<ServiceCategory, string> =
  SERVICE_CATEGORY_OPTIONS.reduce(
    (accumulator, option) => {
      accumulator[option.key] = option.label;
      return accumulator;
    },
    {} as Record<ServiceCategory, string>,
  );

export default function PlacesScreen({ navigation }: PlacesScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [selectedCategory, setSelectedCategory] =
    useState<ServiceCategory | null>(null);
  const [useNearbyMode, setUseNearbyMode] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const {
    location,
    status: locationStatus,
    message: locationMessage,
    canOpenSettings,
    requestLocation,
    openLocationSettings,
  } = useLocation();

  const { status, services, errorMessage, refetch } = usePlaces(
    selectedCategory,
    { location, nearbyOnly: useNearbyMode, searchQuery: activeSearch },
  );

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleCategoryPress = useCallback((key: ServiceCategory) => {
    setSelectedCategory((previous) => (previous === key ? null : key));
  }, []);

  const handleUseCurrentLocationPress = useCallback(() => {
    if (useNearbyMode && locationStatus === 'available') {
      setUseNearbyMode(false);
      return;
    }
    setUseNearbyMode(true);
    requestLocation();
  }, [locationStatus, requestLocation, useNearbyMode]);

  const effectiveStatus = useNearbyMode
    ? locationStatus === 'checking' || locationStatus === 'idle'
      ? 'loading'
      : locationStatus === 'unavailable'
        ? 'location-error'
        : status
    : status;

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="Public Services"
        subtitle="Hospitals, civic offices & essential services"
        onBackPress={handleBackPress}
      />

      <View style={styles.contentWrap}>
        <AppCard elevation="sm" style={styles.locationCard}>
          <AppInput
            placeholder="Search hospitals, fire stations, offices..."
            value={searchText}
            onChangeText={(val) => {
              setSearchText(val);
              if (!val.trim()) setActiveSearch('');
            }}
            onSubmitEditing={() => setActiveSearch(searchText.trim())}
            returnKeyType="search"
            leftIcon={<AppIcon name="search" size="sm" color={theme.colors.textSecondary} />}
          />
          <ButtonGroup>
            <AppButton
              label="Search Services"
              variant="primary"
              size="sm"
              fullWidth={false}
              onPress={() => setActiveSearch(searchText.trim())}
              disabled={!searchText.trim()}
            />
            {activeSearch ? (
              <AppButton
                label="Clear"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => {
                  setSearchText('');
                  setActiveSearch('');
                }}
              />
            ) : null}
          </ButtonGroup>
        </AppCard>

        <AppCard elevation="sm" style={styles.locationCard}>
          <View style={styles.locationRow}>
            <View style={styles.locationIconBox}>
              <AppIcon name="map-pin" size="sm" color={theme.colors.primary} />
            </View>
            <View style={styles.locationTextWrap}>
              <Text style={styles.locationTitle}>
                {useNearbyMode ? 'Nearby GPS Search' : 'Directory View'}
              </Text>
              <Text style={styles.locationPlaceholder}>
                {useNearbyMode && location
                  ? `Showing services near ${location.coordinates[1].toFixed(4)}, ${location.coordinates[0].toFixed(4)}`
                  : useNearbyMode && locationStatus === 'checking'
                    ? 'Acquiring current device location...'
                    : 'Showing mapped public services'}
              </Text>
            </View>
          </View>
          <AppButton
            label={
              useNearbyMode && locationStatus === 'available'
                ? 'Show Full Directory'
                : 'Use Current Location'
            }
            onPress={handleUseCurrentLocationPress}
            variant={
              useNearbyMode && locationStatus === 'available'
                ? 'secondary'
                : 'primary'
            }
            size="md"
            loading={useNearbyMode && locationStatus === 'checking'}
            loadingLabel="Locating..."
            leftIcon={
              <AppIcon
                name="navigation"
                size="xs"
                color={
                  useNearbyMode && locationStatus === 'available'
                    ? theme.colors.text
                    : theme.colors.onPrimary
                }
              />
            }
          />
        </AppCard>

        <SectionHeader
          title="Filter by Category"
          actionLabel={selectedCategory ? 'Clear' : undefined}
          onActionPress={selectedCategory ? () => setSelectedCategory(null) : undefined}
        />

        <View style={styles.categoryGrid}>
          {SERVICE_CATEGORY_OPTIONS.map((category) => (
            <View key={category.key} style={styles.categoryItem}>
              <ChoiceChip
                label={category.label}
                selected={selectedCategory === category.key}
                onPress={() => handleCategoryPress(category.key)}
                size="md"
                fullWidth
                style={styles.categoryChipOverride}
              />
            </View>
          ))}
        </View>

        <SectionHeader
          title={
            selectedCategory
              ? `${CATEGORY_LABEL_BY_KEY[selectedCategory]} Nearby`
              : useNearbyMode
                ? 'Nearby Places'
                : 'Mapped Places'
          }
          style={styles.resultsHeader}
        />

        {effectiveStatus === 'loading' ? <SkeletonList count={3} /> : null}

        {effectiveStatus === 'location-error' ? (
          <ErrorState
            title="Location unavailable"
            message={
              locationMessage ??
              'Enable GPS/location permissions and retry.'
            }
            onRetry={canOpenSettings ? openLocationSettings : requestLocation}
            retryLabel={canOpenSettings ? 'Open Settings' : 'Retry Location'}
          />
        ) : null}

        {effectiveStatus === 'error' ? (
          <ErrorState
            title="Couldn't load places"
            message={errorMessage ?? 'Please try again.'}
            onRetry={refetch}
          />
        ) : null}

        {effectiveStatus === 'empty' ? (
          <EmptyState
            icon="building"
            title="No places found"
            description={
              useNearbyMode
                ? 'No mapped public services were found near your current location.'
                : 'No mapped public services matched this category.'
            }
          />
        ) : null}

        {effectiveStatus === 'success'
          ? services.map((service) => (
            <AppCard
              key={service._id}
              elevation="sm"
              style={styles.placeCard}
              onPress={() => {
                if (service.location?.coordinates) {
                  navigation.navigate('Home', {
                    screen: 'Map',
                    params: {
                      targetPlace: {
                        id: service._id,
                        name: service.name,
                        category: CATEGORY_LABEL_BY_KEY[service.category],
                        coordinates: service.location.coordinates,
                        address: service.address,
                      },
                    },
                  });
                }
              }}
            >
              <View style={styles.placeCardHeader}>
                <View style={styles.placeIcon}>
                  <AppIcon name="building" size="sm" color={theme.colors.primary} />
                </View>
                <View style={styles.placeBody}>
                  <View style={styles.placeTopRow}>
                    <Text style={styles.placeName} numberOfLines={1}>
                      {service.name}
                    </Text>
                    <StatusBadge
                      label={CATEGORY_LABEL_BY_KEY[service.category]}
                      tone="info"
                    />
                  </View>
                  <Text style={styles.placeAddress}>{service.address}</Text>
                </View>
              </View>
            </AppCard>
          ))
          : null}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    locationCard: {
      marginBottom: theme.spacing.lg,
      padding: theme.spacing.md,
    },
    locationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    locationIconBox: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    locationTextWrap: {
      flex: 1,
    },
    locationTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    locationPlaceholder: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    categoryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginHorizontal: -theme.spacing.xs,
      marginBottom: theme.spacing.md,
    },
    categoryItem: {
      width: '50%',
      paddingHorizontal: theme.spacing.xs,
      marginBottom: theme.spacing.sm,
    },
    categoryChipOverride: {
      borderRadius: theme.radius.md,
    },
    resultsHeader: {
      marginTop: theme.spacing.xs,
    },
    placeCard: {
      marginBottom: theme.spacing.sm,
      padding: theme.spacing.md,
    },
    placeCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    placeIcon: {
      width: 38,
      height: 38,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    placeBody: {
      flex: 1,
    },
    placeTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.sm,
      marginBottom: 4,
    },
    placeName: {
      flex: 1,
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    placeAddress: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      lineHeight: 17,
    },
  });

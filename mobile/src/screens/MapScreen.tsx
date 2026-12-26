import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import SerpentisMap, {
  type EnvironmentalPinSelection,
} from '../components/map/SerpentisMap';
import {
  MAP_TEST_INITIAL_ZOOM,
  NEARBY_REPORTS_RADIUS_METERS,
} from '../config/map';
import { useNearbyReports } from '../hooks/useNearbyReports';
import { usePlaces } from '../hooks/usePlaces';
import { useHeritage } from '../hooks/useHeritage';
import type { Place } from '../types/place';
import type { PublicService, ServiceCategory } from '../types/publicService';
import { useLocation } from '../hooks/useLocation';
import type { MainTabParamList, RootStackParamList } from '../navigation/AppNavigator';
import type { Report, ReportStatus } from '../types/report';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getMapLayersRequest } from '../api/environment';
import type { MapLayersData } from '../types/environment';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import IconButton from '../components/Button/IconButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppIcon from '../components/Icon/AppIcon';
import BottomSheet from '../components/Sheet/BottomSheet';
import SafeImage from '../components/Media/SafeImage';
import { StatusBadge, type StatusTone } from '../components/Status/StatusIndicator';
import WeatherAttributionLink from '../components/Status/WeatherAttributionLink';

type MapScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Map'>,
  NativeStackScreenProps<RootStackParamList>
>;

const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  pending: 'Pending',
  'in-progress': 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

const REPORT_STATUS_TONE: Record<ReportStatus, StatusTone> = {
  pending: 'warning',
  'in-progress': 'info',
  resolved: 'success',
  rejected: 'danger',
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatRelativeTime(createdAt: string): string {
  const createdTimestamp = new Date(createdAt).getTime();
  if (Number.isNaN(createdTimestamp)) return '';
  const elapsedMs = Date.now() - createdTimestamp;
  if (elapsedMs < MINUTE_MS) return 'Just now';
  if (elapsedMs < HOUR_MS) return `${Math.floor(elapsedMs / MINUTE_MS)}m ago`;
  if (elapsedMs < DAY_MS) return `${Math.floor(elapsedMs / HOUR_MS)}h ago`;
  return `${Math.floor(elapsedMs / DAY_MS)}d ago`;
}

function MapPreviewImage({
  uri,
  styles,
}: {
  uri: string;
  styles: ReturnType<typeof createStyles>;
}) {
  if (!uri || typeof uri !== 'string' || uri.trim() === '') {
    return null;
  }

  return (
    <SafeImage
      uri={uri}
      containerStyle={styles.previewImage}
      resizeMode="cover"
      showRetryOnError
      compactFallback
      fallbackLabel="Photo preview unavailable"
      accessibilityLabel="Report preview photo"
    />
  );
}

interface LayerToggles {
  climatePin: boolean;
  aqiStations: boolean;
  civicReports: boolean;
  pollution: boolean;
  garbage: boolean;
  water: boolean;
  waterlogging: boolean;
  greenSpaces: boolean;
  publicServices: boolean;
  heritage: boolean;
}

const DEFAULT_LAYERS: LayerToggles = {
  climatePin: true,
  aqiStations: true,
  civicReports: true,
  pollution: true,
  garbage: true,
  water: true,
  waterlogging: true,
  greenSpaces: true,
  publicServices: true,
  heritage: true,
};

export default function MapScreen({ navigation, route }: MapScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedCity } = useCity();
  const {
    location,
    status,
    message,
    canOpenSettings,
    requestLocation,
    openLocationSettings,
  } = useLocation({ watch: true });
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory | null>(null);
  const {
    services: publicServices,
    status: servicesStatus,
    errorMessage: servicesError,
    refetch: refetchPublicServices,
  } = usePlaces(serviceCategory, {
    location,
    distanceMeters: NEARBY_REPORTS_RADIUS_METERS,
    nearbyOnly: true,
  });
  const areServicesLoading = servicesStatus === 'loading';
  const { places: heritagePlacesRaw } = useHeritage(null);
  const [recenterTrigger, setRecenterTrigger] = useState(0);

  const {
    reports,
    status: nearbyStatus,
    isLoading: areReportsLoading,
    errorMessage: nearbyError,
    retry: retryNearbyReports,
  } = useNearbyReports(location);

  const [mapLayers, setMapLayers] = useState<MapLayersData | null>(null);
  const [layersError, setLayersError] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerToggles>(DEFAULT_LAYERS);
  const [layersModalVisible, setLayersModalVisible] = useState(false);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [selectedPlace, setSelectedPlace] = useState(route.params?.targetPlace);
  const [selectedEnvPin, setSelectedEnvPin] =
    useState<EnvironmentalPinSelection | null>(null);
  const insets = useSafeAreaInsets();

  const locLon = location?.coordinates[0];
  const locLat = location?.coordinates[1];

  const loadSmartCityLayers = useCallback(async () => {
    try {
      setLayersError(null);
      const res = await getMapLayersRequest({
        slug: selectedCity.slug,
        lat: locLat,
        lon: locLon,
      });
      if (res.success && 'data' in res) {
        setMapLayers(res.data);
      } else {
        setLayersError('Smart City layers unavailable');
      }
    } catch {
      setLayersError('Smart City layers unavailable');
    }
  }, [locLat, locLon, selectedCity.slug]);

  useEffect(() => {
    if (route.params?.targetPlace) {
      setSelectedReport(null);
      setSelectedEnvPin(null);
      setSelectedPlace(route.params.targetPlace);
    }
  }, [route.params?.targetPlace]);

  useEffect(() => {
    requestLocation();
  }, [requestLocation]);

  useEffect(() => {
    loadSmartCityLayers();
  }, [loadSmartCityLayers]);

  const toggleLayer = useCallback((key: keyof LayerToggles) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handlePlaceMarkerPress = useCallback((place: Place) => {
    setSelectedReport(null);
    setSelectedEnvPin(null);
    setSelectedPlace({
      id: place._id,
      name: place.name,
      category: place.category as string,
      coordinates: place.location.coordinates,
      address: place.address,
    });
  }, []);

  const handleServiceMarkerPress = useCallback((service: PublicService) => {
    setSelectedReport(null);
    setSelectedEnvPin(null);
    setSelectedPlace({
      id: service._id,
      name: service.name,
      category: service.category as string,
      coordinates: service.location.coordinates,
      address: service.address,
    });
  }, []);

  const handleReportMarkerPress = useCallback((report: Report) => {
    setSelectedPlace(undefined);
    setSelectedEnvPin(null);
    setSelectedReport(report);
  }, []);

  const handleEnvMarkerPress = useCallback((item: EnvironmentalPinSelection) => {
    setSelectedReport(null);
    setSelectedPlace(undefined);
    setSelectedEnvPin(item);
  }, []);

  const handleClosePreviewPress = useCallback(() => {
    setSelectedReport(null);
    setSelectedPlace(undefined);
    setSelectedEnvPin(null);
  }, []);

  const handleRetryNearbyPress = useCallback(() => {
    setSelectedReport(null);
    retryNearbyReports();
    refetchPublicServices();
    loadSmartCityLayers();
  }, [retryNearbyReports, refetchPublicServices, loadSmartCityLayers]);

  const handleRecenterPress = useCallback(() => {
    if (location) {
      setSelectedPlace(undefined);
      setRecenterTrigger((prev) => prev + 1);
      return;
    }
    requestLocation();
  }, [location, requestLocation]);

  const handleGetDirections = useCallback(async () => {
    if (!selectedPlace?.coordinates || selectedPlace.coordinates.length < 2) {
      Alert.alert('Error', 'Invalid coordinates for this place.');
      return;
    }
    const [longitude, latitude] = selectedPlace.coordinates;

    if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
      Alert.alert('Error', 'Invalid coordinate bounds.');
      return;
    }

    const url = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Error', 'Could not open Maps application.');
    }
  }, [selectedPlace]);

  const envMarkers = useMemo(() => {
    if (!mapLayers) return [];
    const list: Array<{
      _id: string;
      title: string;
      category: string;
      status?: string;
      location: { coordinates: [number, number] };
      kind: 'pollution' | 'garbage' | 'water' | 'waterlogging' | 'green';
    }> = [];

    if (layers.pollution) {
      mapLayers.layers.pollutionHotspots.forEach((r) =>
        list.push({ ...r, kind: 'pollution' }),
      );
    }
    if (layers.garbage) {
      mapLayers.layers.garbageHotspots.forEach((r) =>
        list.push({ ...r, kind: 'garbage' }),
      );
    }
    if (layers.water) {
      mapLayers.layers.waterContamination.forEach((r) =>
        list.push({ ...r, kind: 'water' }),
      );
    }
    if (layers.waterlogging) {
      mapLayers.layers.waterlogging.forEach((r) =>
        list.push({ ...r, kind: 'waterlogging' }),
      );
    }
    if (layers.greenSpaces) {
      mapLayers.layers.greenSpaces.forEach((p) =>
        list.push({
          _id: p._id,
          title: p.name,
          category: p.category,
          location: p.location,
          kind: 'green',
        }),
      );
    }
    return list;
  }, [layers, mapLayers]);

  const cityInitialCoord: [number, number] = [
    selectedCity.longitude,
    selectedCity.latitude,
  ];

  const LAYER_LEGEND_ITEMS = [
    { key: 'climatePin', label: 'Weather & Modeled AQI Pill', color: theme.colors.primary, shape: 'Pill' },
    { key: 'aqiStations', label: 'Official AQI Monitoring Stations', color: theme.colors.primary, shape: 'Square' },
    { key: 'pollution', label: 'Air / Industrial / Smoke Hotspots', color: '#F97316', shape: 'Circle' },
    { key: 'garbage', label: 'Garbage / Dumping Hotspots', color: '#EAB308', shape: 'Circle' },
    { key: 'water', label: 'Water Contamination Reports', color: '#06B6D4', shape: 'Circle' },
    { key: 'waterlogging', label: 'Waterlogging / Flood Risk Reports', color: '#3B82F6', shape: 'Circle' },
    { key: 'greenSpaces', label: 'Parks & Green Spaces', color: '#22C55E', shape: 'Circle' },
    { key: 'civicReports', label: 'All Civic Reports', color: '#EF4444', shape: 'Circle' },
    { key: 'publicServices', label: 'Hospitals & Public Services', color: '#0284C7', shape: 'Circle' },
    { key: 'heritage', label: 'Heritage Landmarks', color: '#8B5CF6', shape: 'Circle' },
  ] as const;

  return (
    <View style={styles.container}>
      <SerpentisMap
        location={location}
        reports={layers.civicReports ? reports : []}
        places={layers.heritage && serviceCategory === null ? heritagePlacesRaw : []}
        services={layers.publicServices ? publicServices : []}
        weatherPin={layers.climatePin ? mapLayers?.weatherPin : null}
        airQualityGrid={layers.climatePin ? mapLayers?.airQualityGrid : null}
        aqiStations={layers.aqiStations ? mapLayers?.layers.aqiStations : []}
        envMarkers={envMarkers}
        onReportMarkerPress={handleReportMarkerPress}
        onPlaceMarkerPress={handlePlaceMarkerPress}
        onServiceMarkerPress={handleServiceMarkerPress}
        onEnvMarkerPress={handleEnvMarkerPress}
        initialCoordinate={cityInitialCoord}
        initialZoom={selectedPlace ? 15 : MAP_TEST_INITIAL_ZOOM}
        targetCoordinate={selectedPlace?.coordinates}
        targetMarkerId={selectedPlace?.id}
        recenterTrigger={recenterTrigger}
      />

      <View
        style={[styles.topControls, { top: Math.max(insets.top, 12) }]}
        pointerEvents="box-none"
      >
        <View style={styles.topHeaderRow} pointerEvents="box-none">
          <View style={styles.topLeftGroup} pointerEvents="box-none">
            {navigation.canGoBack() ? (
              <IconButton
                icon="arrow-left"
                onPress={() => navigation.goBack()}
                accessibilityLabel="Go back"
                variant="surface"
                size="sm"
              />
            ) : null}
            <ChoiceChip
              label={selectedCity.name}
              onPress={() => navigation.navigate('CitySelector')}
              leftIcon="map-pin"
              rightIcon="chevron-down"
              size="sm"
              accessibilityLabel={`Selected city: ${selectedCity.name}. Tap to change`}
              style={styles.cityChip}
            />
          </View>

          <View style={styles.topRightGroup} pointerEvents="box-none">
            <IconButton
              icon="layers"
              onPress={() => setLayersModalVisible(true)}
              accessibilityLabel="Toggle map layers"
              variant="surface"
              active={layersModalVisible}
              size="sm"
            />
            <IconButton
              icon="navigation"
              onPress={handleRecenterPress}
              accessibilityLabel="Center on current location"
              variant="surface"
              active={Boolean(location)}
              size="sm"
            />
          </View>
        </View>

        <View style={styles.filterRow} pointerEvents="box-none">
          {(
            [
              { key: null, label: 'All' },
              { key: 'hospital', label: 'Hospitals' },
              { key: 'police', label: 'Police' },
            ] as const
          ).map((chip) => (
            <ChoiceChip
              key={chip.label}
              label={chip.label}
              selected={serviceCategory === chip.key}
              onPress={() => setServiceCategory(chip.key)}
              size="sm"
            />
          ))}
        </View>

        <View style={styles.statusContainer} pointerEvents="box-none">
          {status === 'checking' || areReportsLoading || areServicesLoading ? (
            <View style={styles.statusPill}>
              <ActivityIndicator color={theme.colors.primary} size="small" />
              <Text style={styles.statusText}>
                {status === 'checking' ? 'Getting location...' : 'Syncing map...'}
              </Text>
            </View>
          ) : null}

          {status === 'unavailable' ? (
            <View style={styles.statusPillError}>
              <AppIcon name="alert-circle" size="xs" color={theme.colors.error} />
              <Text style={styles.errorText} numberOfLines={2}>
                {message ?? 'GPS Unavailable'}
              </Text>
              <Pressable
                onPress={requestLocation}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Retry GPS location"
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
              {canOpenSettings ? (
                <Pressable
                  onPress={openLocationSettings}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Open device settings"
                  style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.retryText}>Settings</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {nearbyStatus === 'error' || servicesStatus === 'error' || layersError ? (
            <View style={styles.statusPillError}>
              <AppIcon name="alert-circle" size="xs" color={theme.colors.error} />
              <Text style={styles.errorText} numberOfLines={2}>
                {nearbyError ?? servicesError ?? layersError ?? 'Failed to load nearby data'}
              </Text>
              <Pressable
                onPress={handleRetryNearbyPress}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Retry nearby search"
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      <BottomSheet
        visible={layersModalVisible}
        onClose={() => setLayersModalVisible(false)}
        title="Map Layers & Legend"
        subtitle="Toggle telemetry, hazards, and civic markers"
      >
        {LAYER_LEGEND_ITEMS.map((item) => {
          const active = layers[item.key];
          return (
            <Pressable
              key={item.key}
              onPress={() => toggleLayer(item.key)}
              style={styles.layerToggleRow}
            >
              <View style={styles.layerLeft}>
                <View
                  style={[
                    styles.legendDot,
                    item.shape === 'Square' ? styles.legendSquare : styles.legendCircle,
                    { backgroundColor: item.color },
                  ]}
                />
                <Text style={styles.layerLabel}>{item.label}</Text>
              </View>
              <StatusBadge
                label={active ? 'ON' : 'OFF'}
                tone={active ? 'primary' : 'neutral'}
              />
            </Pressable>
          );
        })}
      </BottomSheet>

      {selectedReport || selectedPlace || selectedEnvPin ? (
        <SafeAreaView
          edges={['bottom']}
          pointerEvents="box-none"
          style={styles.previewOverlay}
        >
          <View pointerEvents="auto" style={styles.previewContainer}>
            {selectedReport ? (
              <AppCard
                elevation="lg"
                style={styles.previewCard}
                onPress={() =>
                  navigation.navigate('ReportDetails', {
                    reportId: selectedReport._id,
                  })
                }
              >
                <View style={styles.previewHeader}>
                  <View style={styles.previewTitleContainer}>
                    <Text style={styles.previewTitle} numberOfLines={2}>
                      {selectedReport.title}
                    </Text>
                    <View style={styles.metaRow}>
                      <StatusBadge label={selectedReport.category} tone="primary" />
                      <StatusBadge
                        label={
                          REPORT_STATUS_LABELS[selectedReport.status] ||
                          selectedReport.status
                        }
                        tone={REPORT_STATUS_TONE[selectedReport.status] || 'neutral'}
                      />
                      <Text style={styles.dateText}>
                        {formatRelativeTime(selectedReport.createdAt)}
                      </Text>
                    </View>
                  </View>
                  <IconButton
                    icon="x"
                    onPress={handleClosePreviewPress}
                    accessibilityLabel="Close preview"
                    size="sm"
                    variant="surface"
                  />
                </View>

                {selectedReport.description ? (
                  <Text style={styles.previewDescription} numberOfLines={2}>
                    {selectedReport.description}
                  </Text>
                ) : null}

                {selectedReport.images && selectedReport.images[0] ? (
                  <MapPreviewImage
                    uri={selectedReport.images[0]}
                    styles={styles}
                  />
                ) : null}
              </AppCard>
            ) : selectedPlace ? (
              <AppCard elevation="lg" style={styles.previewCard}>
                <View style={styles.previewHeader}>
                  <View style={styles.previewTitleContainer}>
                    <Text style={styles.previewTitle} numberOfLines={2}>
                      {selectedPlace.name}
                    </Text>
                    <StatusBadge label={selectedPlace.category} tone="info" />
                  </View>
                  <IconButton
                    icon="x"
                    onPress={handleClosePreviewPress}
                    accessibilityLabel="Close preview"
                    size="sm"
                    variant="surface"
                  />
                </View>
                {selectedPlace.address ? (
                  <Text style={styles.previewDescription} numberOfLines={2}>
                    {selectedPlace.address}
                  </Text>
                ) : null}
                <View style={styles.placeActionContainer}>
                  <AppButton
                    label="Get Directions"
                    onPress={handleGetDirections}
                    size="sm"
                    leftIcon={<AppIcon name="navigation" size="xs" color={theme.colors.onPrimary} />}
                  />
                </View>
              </AppCard>
            ) : selectedEnvPin ? (
              <AppCard elevation="lg" style={styles.previewCard}>
                <View style={styles.previewHeader}>
                  <View style={styles.previewTitleContainer}>
                    <StatusBadge
                      label={selectedEnvPin.badge}
                      colorHex={selectedEnvPin.color}
                    />
                    <Text style={styles.previewTitleSpaced} numberOfLines={2}>
                      {selectedEnvPin.title}
                    </Text>
                  </View>
                  <IconButton
                    icon="x"
                    onPress={handleClosePreviewPress}
                    accessibilityLabel="Close preview"
                    size="sm"
                    variant="surface"
                  />
                </View>
                <Text style={styles.previewDescription}>{selectedEnvPin.subtitle}</Text>
                {selectedEnvPin.provider || selectedEnvPin.attribution ? (
                  <WeatherAttributionLink
                    provider={selectedEnvPin.provider}
                    attribution={selectedEnvPin.attribution}
                    containerStyle={styles.envAttributionRow}
                  />
                ) : null}
              </AppCard>
            ) : null}
          </View>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    topControls: {
      position: 'absolute',
      left: theme.spacing.md,
      right: theme.spacing.md,
      gap: 8,
      zIndex: 10,
    },
    topHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    topLeftGroup: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    topRightGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    cityChip: {
      flexShrink: 1,
      ...theme.shadows.sm,
    },
    statusContainer: {
      alignItems: 'flex-start',
      gap: 6,
    },
    filterRow: {
      flexDirection: 'row',
      gap: 6,
      flexWrap: 'wrap',
    },
    pressed: {
      opacity: 0.72,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.border,
      gap: 5,
      ...theme.shadows.sm,
    },
    statusPillError: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.error,
      gap: 6,
    },
    statusText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    errorText: {
      fontSize: 12,
      color: theme.colors.error,
      flexShrink: 1,
      maxWidth: 220,
    },
    retryButton: {
      marginLeft: 2,
      paddingHorizontal: 4,
    },
    retryText: {
      fontSize: 12,
      color: theme.colors.primary,
      fontWeight: theme.typography.fontWeights.bold,
    },
    layerToggleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    layerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
      paddingRight: theme.spacing.sm,
    },
    legendDot: {
      width: 14,
      height: 14,
      borderWidth: 1.5,
      borderColor: theme.colors.white,
    },
    legendSquare: {
      borderRadius: 4,
    },
    legendCircle: {
      borderRadius: 8,
    },
    layerLabel: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.text,
      fontWeight: theme.typography.fontWeights.medium,
    },
    previewOverlay: {
      ...(StyleSheet.absoluteFill as object),
      justifyContent: 'flex-end',
      zIndex: 20,
    },
    previewContainer: {
      padding: theme.spacing.md,
      paddingBottom: theme.spacing.md,
    },
    previewCard: {
      padding: theme.spacing.md,
    },
    previewHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
    },
    previewTitleContainer: {
      flex: 1,
      marginRight: theme.spacing.sm,
    },
    previewTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: 6,
    },
    previewTitleSpaced: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginTop: 6,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    dateText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
    },
    previewDescription: {
      marginTop: 8,
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 19,
    },
    previewImage: {
      width: '100%',
      height: 120,
      marginTop: 10,
      borderRadius: theme.radius.md,
    },
    placeActionContainer: {
      marginTop: theme.spacing.md,
    },
    envAttributionRow: {
      justifyContent: 'flex-start',
      marginTop: 6,
    },
  });

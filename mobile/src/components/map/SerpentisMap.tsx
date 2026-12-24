import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type CameraRef,
  type GeoJSONSourceRef,
} from '@maplibre/maplibre-react-native';
import type { GeoJSONPoint, Report } from '../../types/report';
import type { Place } from '../../types/place';
import type { PublicService } from '../../types/publicService';
import type { MapLayersData } from '../../types/environment';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';
import {
  MAP_TEST_INITIAL_COORDINATE,
  MAP_TEST_INITIAL_ZOOM,
  OPENFREEMAP_STYLE_URL,
} from '../../config/map';
import AppIcon from '../Icon/AppIcon';

export interface EnvironmentalPinSelection {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  color: string;
  coordinates: [number, number];
  provider?: string | undefined;
  attribution?: string | undefined;
}

interface SerpentisMapProps {
  location?: GeoJSONPoint | null;
  reports?: Report[];
  places?: Place[];
  services?: PublicService[];
  weatherPin?: MapLayersData['weatherPin'] | null;
  airQualityGrid?: MapLayersData['airQualityGrid'] | null;
  aqiStations?: MapLayersData['layers']['aqiStations'];
  envMarkers?: Array<{
    _id: string;
    title: string;
    category: string;
    status?: string;
    location: { coordinates: [number, number] };
    kind: 'pollution' | 'garbage' | 'water' | 'waterlogging' | 'green';
  }>;
  onReportMarkerPress?: (report: Report) => void;
  onPlaceMarkerPress?: (place: Place) => void;
  onServiceMarkerPress?: (service: PublicService) => void;
  onEnvMarkerPress?: (item: EnvironmentalPinSelection) => void;
  initialCoordinate?: [number, number];
  targetCoordinate?: [number, number];
  targetMarkerId?: string;
  initialZoom?: number;
  recenterTrigger?: number;
  style?: StyleProp<ViewStyle>;
}

const ENV_KIND_COLOR: Record<string, string> = {
  pollution: '#F97316',
  garbage: '#EAB308',
  water: '#06B6D4',
  waterlogging: '#3B82F6',
  green: '#22C55E',
};

export default function SerpentisMap({
  location,
  reports,
  places,
  services,
  weatherPin,
  airQualityGrid,
  aqiStations,
  envMarkers,
  onReportMarkerPress,
  onPlaceMarkerPress,
  onServiceMarkerPress,
  onEnvMarkerPress,
  initialCoordinate = MAP_TEST_INITIAL_COORDINATE,
  targetCoordinate,
  targetMarkerId,
  initialZoom = MAP_TEST_INITIAL_ZOOM,
  recenterTrigger = 0,
  style,
}: SerpentisMapProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const cameraRef = useRef<CameraRef>(null);
  const reportsSourceRef = useRef<GeoJSONSourceRef>(null);
  const poiSourceRef = useRef<GeoJSONSourceRef>(null);
  const hasCenteredOnUserRef = useRef(false);
  const lastTargetKeyRef = useRef<string | null>(null);
  const lastRecenterTriggerRef = useRef(recenterTrigger);
  const [isMapReady, setIsMapReady] = useState(false);
  const [mapLoadFailed, setMapLoadFailed] = useState(false);

  const currentCoordinate =
    location &&
    location.coordinates.length === 2 &&
    Number.isFinite(location.coordinates[0]) &&
    Number.isFinite(location.coordinates[1]) &&
    location.coordinates[0] >= -180 &&
    location.coordinates[0] <= 180 &&
    location.coordinates[1] >= -90 &&
    location.coordinates[1] <= 90
      ? location.coordinates
      : null;
  const longitude = currentCoordinate?.[0];
  const latitude = currentCoordinate?.[1];
  const currentLocationFeature = useMemo(() => {
    if (longitude === undefined || latitude === undefined) {
      return null;
    }

    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          id: 'serpentis-current-location',
          properties: {},
          geometry: {
            type: 'Point' as const,
            coordinates: [longitude, latitude] as [number, number],
          },
        },
      ],
    };
  }, [latitude, longitude]);

  const reportLookup = useMemo(() => {
    const map: Record<string, Report> = {};
    (reports ?? []).forEach((r) => {
      map[r._id] = r;
    });
    return map;
  }, [reports]);

  const reportsGeoJson = useMemo(() => {
    const features = (reports ?? []).flatMap((report) => {
      const coords: unknown = report.location?.coordinates;
      if (
        !Array.isArray(coords) ||
        coords.length !== 2 ||
        !coords.every((c) => typeof c === 'number' && Number.isFinite(c))
      ) {
        return [];
      }
      return [
        {
          type: 'Feature' as const,
          id: `rep-${report._id}`,
          properties: {
            entityType: 'report',
            entityId: report._id,
            category: report.category,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: coords as [number, number],
          },
        },
      ];
    });
    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [reports]);

  const placeLookup = useMemo(() => {
    const map: Record<string, Place> = {};
    (places ?? []).forEach((p) => {
      map[p._id] = p;
    });
    return map;
  }, [places]);

  const serviceLookup = useMemo(() => {
    const map: Record<string, PublicService> = {};
    (services ?? []).forEach((s) => {
      map[s._id] = s;
    });
    return map;
  }, [services]);

  const envSelectionLookup = useMemo(() => {
    const map: Record<string, EnvironmentalPinSelection> = {};
    (aqiStations ?? []).forEach((st) => {
      const coords = st.location?.coordinates;
      if (!Array.isArray(coords) || coords.length !== 2) return;
      map[`station:${st._id}`] = {
        id: st._id,
        title: st.name,
        subtitle: `${st.provider} (${st.reliabilityTier})`,
        badge: 'OFFICIAL STATION',
        color: theme.colors.primary,
        coordinates: coords,
      };
    });
    (envMarkers ?? []).forEach((item) => {
      const coords = item.location?.coordinates;
      if (!Array.isArray(coords) || coords.length !== 2) return;
      const color = ENV_KIND_COLOR[item.kind] || '#F97316';
      map[`env:${item.kind}:${item._id}`] = {
        id: item._id,
        title: item.title,
        subtitle: `Category: ${item.category}${item.status ? ` • ${item.status}` : ''}`,
        badge: item.kind === 'green' ? 'GREEN SPACE' : 'CITIZEN REPORT',
        color,
        coordinates: coords,
      };
    });
    return map;
  }, [aqiStations, envMarkers, theme.colors.primary]);

  const poiGeoJson = useMemo(() => {
    const features: Array<{
      type: 'Feature';
      id: string;
      properties: Record<string, string>;
      geometry: { type: 'Point'; coordinates: [number, number] };
    }> = [];

    (places ?? []).forEach((place) => {
      const coords: unknown = place.location?.coordinates;
      if (
        !Array.isArray(coords) ||
        coords.length !== 2 ||
        !coords.every((c) => typeof c === 'number' && Number.isFinite(c))
      ) {
        return;
      }
      features.push({
        type: 'Feature',
        id: `plc-${place._id}`,
        properties: {
          entityType: 'place',
          entityId: place._id,
          color: '#8B5CF6',
        },
        geometry: {
          type: 'Point',
          coordinates: coords as [number, number],
        },
      });
    });

    (services ?? []).forEach((service) => {
      const coords: unknown = service.location?.coordinates;
      if (
        !Array.isArray(coords) ||
        coords.length !== 2 ||
        !coords.every((c) => typeof c === 'number' && Number.isFinite(c))
      ) {
        return;
      }
      features.push({
        type: 'Feature',
        id: `svc-${service._id}`,
        properties: {
          entityType: 'service',
          entityId: service._id,
          color: '#0284C7',
        },
        geometry: {
          type: 'Point',
          coordinates: coords as [number, number],
        },
      });
    });

    (aqiStations ?? []).forEach((st) => {
      const coords = st.location?.coordinates;
      if (!Array.isArray(coords) || coords.length !== 2) return;
      features.push({
        type: 'Feature',
        id: `st-${st._id}`,
        properties: {
          entityType: 'env',
          entityId: `station:${st._id}`,
          color: theme.colors.primary,
        },
        geometry: {
          type: 'Point',
          coordinates: coords,
        },
      });
    });

    (envMarkers ?? []).forEach((item) => {
      const coords = item.location?.coordinates;
      if (!Array.isArray(coords) || coords.length !== 2) return;
      features.push({
        type: 'Feature',
        id: `env-${item.kind}-${item._id}`,
        properties: {
          entityType: 'env',
          entityId: `env:${item.kind}:${item._id}`,
          color: ENV_KIND_COLOR[item.kind] || '#F97316',
        },
        geometry: {
          type: 'Point',
          coordinates: coords,
        },
      });
    });

    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [aqiStations, envMarkers, places, services, theme.colors.primary]);

  const handleClusterExpansion = async (
    sourceRef: React.RefObject<GeoJSONSourceRef | null>,
    feature: any,
  ) => {
    const clusterId = Number(feature?.properties?.cluster_id);
    const coords = feature?.geometry?.coordinates;
    if (!Number.isFinite(clusterId) || !Array.isArray(coords) || coords.length !== 2) {
      return;
    }
    try {
      const zoom = await sourceRef.current?.getClusterExpansionZoom(clusterId);
      if (typeof zoom === 'number' && Number.isFinite(zoom)) {
        cameraRef.current?.easeTo({
          center: [coords[0], coords[1]],
          zoom: Math.min(18, zoom + 0.5),
          duration: 350,
        });
      }
    } catch {
      // ignore if map view was torn down
    }
  };

  const handleReportsSourcePress = async (event: any) => {
    const feature = event?.nativeEvent?.features?.[0];
    if (!feature) return;
    if (feature.properties?.cluster) {
      await handleClusterExpansion(reportsSourceRef, feature);
      return;
    }
    const entityId = String(feature.properties?.entityId ?? '');
    const report = reportLookup[entityId];
    if (report) {
      onReportMarkerPress?.(report);
    }
  };

  const handlePoiSourcePress = async (event: any) => {
    const feature = event?.nativeEvent?.features?.[0];
    if (!feature) return;
    if (feature.properties?.cluster) {
      await handleClusterExpansion(poiSourceRef, feature);
      return;
    }
    const entityType = String(feature.properties?.entityType ?? '');
    const entityId = String(feature.properties?.entityId ?? '');
    if (entityType === 'place') {
      const place = placeLookup[entityId];
      if (place) onPlaceMarkerPress?.(place);
    } else if (entityType === 'service') {
      const service = serviceLookup[entityId];
      if (service) onServiceMarkerPress?.(service);
    } else if (entityType === 'env') {
      const selection = envSelectionLookup[entityId];
      if (selection) onEnvMarkerPress?.(selection);
    }
  };

  useEffect(() => {
    if (!isMapReady) return;

    const hasValidTarget =
      Array.isArray(targetCoordinate) &&
      targetCoordinate.length === 2 &&
      Number.isFinite(targetCoordinate[0]) &&
      Number.isFinite(targetCoordinate[1]) &&
      targetCoordinate[0] >= -180 &&
      targetCoordinate[0] <= 180 &&
      targetCoordinate[1] >= -90 &&
      targetCoordinate[1] <= 90;

    if (hasValidTarget && targetCoordinate) {
      const targetKey = `${targetCoordinate[0]},${targetCoordinate[1]}`;
      if (lastTargetKeyRef.current !== targetKey) {
        lastTargetKeyRef.current = targetKey;
        cameraRef.current?.easeTo({
          center: [targetCoordinate[0], targetCoordinate[1]],
          zoom: initialZoom,
          duration: 500,
        });
      }
      return;
    }

    lastTargetKeyRef.current = null;

    if (longitude === undefined || latitude === undefined) {
      return;
    }

    const explicitRecenter =
      recenterTrigger !== lastRecenterTriggerRef.current;

    if (!hasCenteredOnUserRef.current || explicitRecenter) {
      hasCenteredOnUserRef.current = true;
      lastRecenterTriggerRef.current = recenterTrigger;
      cameraRef.current?.easeTo({
        center: [longitude, latitude],
        zoom: initialZoom,
        duration: 500,
      });
    }
  }, [
    initialZoom,
    isMapReady,
    latitude,
    longitude,
    recenterTrigger,
    targetCoordinate,
  ]);

  const handleMapLoaded = () => {
    setMapLoadFailed(false);
    setIsMapReady(true);
  };

  const handleMapLoadFailed = () => {
    setIsMapReady(false);
    setMapLoadFailed(true);
  };

  return (
    <View style={[styles.container, style]}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={OPENFREEMAP_STYLE_URL}
        attribution
        logo
        dragPan
        touchZoom
        doubleTapZoom
        onDidFinishLoadingMap={handleMapLoaded}
        onDidFailLoadingMap={handleMapLoadFailed}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: currentCoordinate ?? initialCoordinate,
            zoom: initialZoom,
          }}
        />
        {currentLocationFeature ? (
          <GeoJSONSource
            id="serpentis-current-location-source"
            data={currentLocationFeature}
          >
            <Layer
              id="serpentis-current-location-layer"
              type="circle"
              paint={{
                'circle-color': theme.colors.primary,
                'circle-radius': 9,
                'circle-stroke-color': theme.colors.white,
                'circle-stroke-width': 3,
              }}
            />
          </GeoJSONSource>
        ) : null}

        {targetCoordinate ? (
          <Marker
            key={targetMarkerId ?? 'target-place-marker'}
            id={targetMarkerId ?? 'target-place-marker'}
            lngLat={targetCoordinate}
          >
            <View style={styles.targetMarker}>
              <AppIcon name="map-pin" size="sm" color={theme.colors.onPrimary} />
            </View>
          </Marker>
        ) : null}

        {weatherPin ? (
          <Marker
            key="weather-grid-pin"
            id="weather-grid-pin"
            lngLat={weatherPin.coordinates}
            onPress={() =>
              onEnvMarkerPress?.({
                id: 'weather-grid',
                title: `${weatherPin.temperatureC.toFixed(1)}°C • ${weatherPin.condition}`,
                subtitle: `Humidity ${weatherPin.humidityPct}% • ${weatherPin.provider}`,
                badge: `${weatherPin.dataType.toUpperCase()} WEATHER`,
                color: theme.colors.primary,
                coordinates: weatherPin.coordinates,
                provider: weatherPin.provider,
                attribution: weatherPin.attribution,
              })
            }
          >
            <View style={styles.climatePillMarker}>
              <Text style={styles.climatePillText}>
                {Math.round(weatherPin.temperatureC)}°C
                {airQualityGrid?.overallAqi !== null &&
                airQualityGrid?.overallAqi !== undefined
                  ? ` · AQI ${airQualityGrid.overallAqi}`
                  : ''}
              </Text>
            </View>
          </Marker>
        ) : null}

        {reportsGeoJson.features.length > 0 ? (
          <GeoJSONSource
            ref={reportsSourceRef}
            id="serpentis-reports-source"
            data={reportsGeoJson}
            cluster
            clusterRadius={46}
            clusterMaxZoom={14}
            onPress={handleReportsSourcePress}
          >
            <Layer
              id="serpentis-reports-clusters"
              type="circle"
              filter={['has', 'point_count']}
              paint={{
                'circle-color': '#EF4444',
                'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 30, 26],
                'circle-stroke-color': '#FFFFFF',
                'circle-stroke-width': 2.5,
              }}
            />
            <Layer
              id="serpentis-reports-cluster-count"
              type="symbol"
              filter={['has', 'point_count']}
              layout={{
                'text-field': ['to-string', ['get', 'point_count']],
                'text-size': 12,
              }}
              paint={{
                'text-color': '#FFFFFF',
              }}
            />
            <Layer
              id="serpentis-reports-points"
              type="circle"
              filter={['!', ['has', 'point_count']]}
              paint={{
                'circle-color': '#EF4444',
                'circle-radius': 8,
                'circle-stroke-color': '#FFFFFF',
                'circle-stroke-width': 2,
              }}
            />
          </GeoJSONSource>
        ) : null}

        {poiGeoJson.features.length > 0 ? (
          <GeoJSONSource
            ref={poiSourceRef}
            id="serpentis-poi-source"
            data={poiGeoJson}
            cluster
            clusterRadius={44}
            clusterMaxZoom={14}
            onPress={handlePoiSourcePress}
          >
            <Layer
              id="serpentis-poi-clusters"
              type="circle"
              filter={['has', 'point_count']}
              paint={{
                'circle-color': '#0EA5E9',
                'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 30, 24],
                'circle-stroke-color': '#FFFFFF',
                'circle-stroke-width': 2,
              }}
            />
            <Layer
              id="serpentis-poi-cluster-count"
              type="symbol"
              filter={['has', 'point_count']}
              layout={{
                'text-field': ['to-string', ['get', 'point_count']],
                'text-size': 12,
              }}
              paint={{
                'text-color': '#FFFFFF',
              }}
            />
            <Layer
              id="serpentis-poi-points"
              type="circle"
              filter={['!', ['has', 'point_count']]}
              paint={{
                'circle-color': ['get', 'color'],
                'circle-radius': 7.5,
                'circle-stroke-color': '#FFFFFF',
                'circle-stroke-width': 2,
              }}
            />
          </GeoJSONSource>
        ) : null}
      </Map>

      {!isMapReady && !mapLoadFailed ? (
        <View pointerEvents="none" style={styles.mapStatus}>
          <ActivityIndicator color={theme.colors.primary} size="small" />
          <Text style={styles.mapStatusText}>Loading map...</Text>
        </View>
      ) : null}

      {mapLoadFailed ? (
        <View pointerEvents="none" style={styles.mapStatus}>
          <AppIcon name="alert-circle" size="sm" color={theme.colors.warning} />
          <Text style={styles.mapStatusText}>
            Map tiles could not load. Check your connection and retry.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      overflow: 'hidden',
    },
    reportMarker: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2.5,
      borderColor: theme.colors.white,
      backgroundColor: '#EF4444',
    },
    placeMarker: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: theme.colors.white,
      backgroundColor: '#8B5CF6',
    },
    serviceMarker: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: theme.colors.white,
      backgroundColor: '#0284C7',
    },
    stationMarker: {
      width: 18,
      height: 18,
      borderRadius: 4,
      borderWidth: 2,
      borderColor: theme.colors.white,
      backgroundColor: theme.colors.primary,
    },
    envCircleMarker: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: theme.colors.white,
    },
    climatePillMarker: {
      backgroundColor: '#0B1220E8',
      borderWidth: 1.5,
      borderColor: theme.colors.primary,
      borderRadius: theme.radius.round,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    climatePillText: {
      color: '#F1F5F9',
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.bold,
    },
    targetMarker: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primary,
      borderRadius: 17,
      borderWidth: 2.5,
      borderColor: theme.colors.white,
      ...theme.shadows.md,
    },
    mapStatus: {
      position: 'absolute',
      top: 16,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      maxWidth: '90%',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      borderRadius: theme.radius.round,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      ...theme.shadows.sm,
    },
    mapStatusText: {
      color: theme.colors.text,
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.medium,
    },
  });

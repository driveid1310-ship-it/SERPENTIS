import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import IconButton from '../components/Button/IconButton';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppIcon, { type AppIconName } from '../components/Icon/AppIcon';
import MiniBarChart from '../components/Charts/MiniBarChart';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import ErrorState from '../components/Feedback/ErrorState';
import { SectionHeader, StatusBadge } from '../components/Status/StatusIndicator';
import WeatherAttributionLink from '../components/Status/WeatherAttributionLink';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useCity } from '../context/CityContext';
import { getWeatherRequest } from '../api/environment';
import { getApiErrorMessage } from '../config/axios';
import type { WeatherData } from '../types/environment';
import { formatWindSpeed } from '../utils/environmentalUnits';

type Props = NativeStackScreenProps<RootStackParamList, 'Weather'>;

function toDisplayTemp(tempC: number, unit: 'C' | 'F'): number {
  return unit === 'F'
    ? Number(((tempC * 9) / 5 + 32).toFixed(1))
    : Number(tempC.toFixed(1));
}

function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function resolveWeatherIcon(
  condition: string,
  weatherCode?: number | null,
): AppIconName {
  const lower = condition.toLowerCase();

  if (typeof weatherCode === 'number' && Number.isFinite(weatherCode)) {
    if (weatherCode === 95 || weatherCode === 96 || weatherCode === 99) {
      return 'cloud-lightning';
    }
    if ((weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82)) {
      return 'cloud-rain';
    }
    if (weatherCode === 45 || weatherCode === 48) {
      return 'cloud-fog';
    }
    if (
      weatherCode === 2 ||
      weatherCode === 3 ||
      (weatherCode >= 71 && weatherCode <= 77) ||
      weatherCode === 85 ||
      weatherCode === 86
    ) {
      return 'cloud';
    }
  }

  if (
    lower.includes('thunder') ||
    lower.includes('lightning') ||
    lower.includes('storm')
  ) {
    return 'cloud-lightning';
  }
  if (lower.includes('rain') || lower.includes('drizzle') || lower.includes('shower')) {
    return 'cloud-rain';
  }
  if (
    lower.includes('fog') ||
    lower.includes('haze') ||
    lower.includes('smog') ||
    lower.includes('smoke') ||
    lower.includes('mist') ||
    lower.includes('dust') ||
    lower.includes('sand')
  ) {
    return 'cloud-fog';
  }
  if (
    lower.includes('cloud') ||
    lower.includes('overcast') ||
    lower.includes('snow') ||
    lower.includes('sleet') ||
    lower.includes('ice') ||
    lower.includes('blizzard')
  ) {
    return 'cloud';
  }
  return 'sun';
}

export default function WeatherScreen({ navigation }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    selectedCity,
    temperatureUnit,
    setTemperatureUnit,
    windSpeedUnit,
    setWindSpeedUnit,
  } = useCity();

  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWeather = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await getWeatherRequest({
          slug: selectedCity.slug,
          unit: temperatureUnit,
          refresh: forceRefresh,
        });
        if (res.success && 'data' in res) {
          setWeather(res.data);
        } else {
          setError('Unable to load weather data.');
        }
      } catch (err) {
        setError(
          getApiErrorMessage(
            err,
            'Could not connect to weather service. Check network and retry.',
          ),
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCity.slug, temperatureUnit],
  );

  useEffect(() => {
    loadWeather(false);
  }, [loadWeather]);

  const hourlyChartItems =
    weather?.hourly24h.slice(0, 8).map((h) => ({
      label: formatTimeShort(h.time).replace(':00', ''),
      value: toDisplayTemp(h.temperatureC, temperatureUnit),
      color: theme.colors.info,
    })) ?? [];

  return (
    <Screen scrollable keyboardAvoiding={false}>
      <Header
        title="Weather Intelligence"
        subtitle={`${selectedCity.name}, ${selectedCity.district}, ${selectedCity.state}`}
        onBackPress={() => navigation.goBack()}
        rightSlot={
          <IconButton
            icon="refresh-cw"
            onPress={() => loadWeather(true)}
            accessibilityLabel="Refresh weather"
            disabled={refreshing}
            size="sm"
            variant="surface"
          />
        }
      />

      <View style={styles.contentWrap}>
        <View style={styles.toolbarRow}>
          <ChoiceChip
            label={selectedCity.name}
            leftIcon="map-pin"
            rightIcon="chevron-down"
            size="sm"
            onPress={() => navigation.navigate('CitySelector')}
            accessibilityLabel={`Change city: ${selectedCity.name}`}
          />

          <ChoiceChip
            label={`°${temperatureUnit}`}
            leftIcon="thermometer"
            selected
            size="sm"
            onPress={() => setTemperatureUnit(temperatureUnit === 'C' ? 'F' : 'C')}
            accessibilityLabel={`Switch temperature unit, currently degrees ${temperatureUnit}`}
          />

          <ChoiceChip
            label={windSpeedUnit === 'ms' ? 'm/s' : 'km/h'}
            leftIcon="wind"
            selected
            size="sm"
            onPress={() => setWindSpeedUnit(windSpeedUnit === 'kmh' ? 'ms' : 'kmh')}
            accessibilityLabel={`Switch wind speed unit, currently ${windSpeedUnit === 'ms' ? 'meters per second' : 'kilometers per hour'}`}
          />
        </View>

        {loading ? (
          <SkeletonList count={3} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadWeather(true)} />
        ) : weather ? (
          <>
            {weather.isMockFallback ? (
              <AppCard style={styles.warnCard}>
                <View style={styles.warnRow}>
                  <AppIcon name="alert-triangle" size="sm" color={theme.colors.warning} />
                  <Text style={styles.warnText}>
                    Offline Demo Fallback: Live weather provider unreachable (
                    {weather.unavailableReason || 'network unavailable'}).
                  </Text>
                </View>
              </AppCard>
            ) : null}

            <AppCard elevation="md" style={styles.heroCard}>
              <View style={styles.heroHeaderRow}>
                <StatusBadge
                  label={`${weather.dataType.toUpperCase()} • ${weather.provider}`}
                  tone="info"
                />
                {weather.isStale ? <StatusBadge label="Stale" tone="warning" /> : null}
              </View>

              <View style={styles.heroMainRow}>
                <View style={styles.heroTempWrap}>
                  <Text style={styles.heroTemp}>
                    {toDisplayTemp(weather.current.temperatureC, temperatureUnit)}°
                    {temperatureUnit}
                  </Text>
                  <Text style={styles.conditionText}>{weather.current.condition}</Text>
                  <Text style={styles.mutedText}>
                    Feels like {toDisplayTemp(weather.current.feelsLikeC, temperatureUnit)}°
                    {temperatureUnit}
                    {weather.current.heatIndexC !== null
                      ? ` • Heat Index ${toDisplayTemp(weather.current.heatIndexC, temperatureUnit)}°${temperatureUnit}`
                      : ''}
                  </Text>
                </View>
                <View style={styles.heroIconCircle}>
                  <AppIcon
                    name={resolveWeatherIcon(
                      weather.current.condition,
                      weather.current.weatherCode,
                    )}
                    size="xl"
                    color={theme.colors.info}
                  />
                </View>
              </View>

              <Text style={styles.timestampText}>
                Observed: {new Date(weather.observationTimestamp).toLocaleString()}
              </Text>
            </AppCard>

            <View style={styles.metricsGrid}>
              <AppCard style={styles.metricTile}>
                <View style={styles.metricTop}>
                  <AppIcon name="droplets" size="xs" color={theme.colors.info} />
                  <Text style={styles.metricLabel}>Humidity</Text>
                </View>
                <Text style={styles.metricVal}>{weather.current.humidityPct}%</Text>
                <Text style={styles.metricSub}>
                  Dew Pt{' '}
                  {weather.current.dewPointC !== null
                    ? `${toDisplayTemp(weather.current.dewPointC, temperatureUnit)}°`
                    : '—'}
                </Text>
              </AppCard>

              <AppCard style={styles.metricTile}>
                <View style={styles.metricTop}>
                  <AppIcon name="wind" size="xs" color={theme.colors.primary} />
                  <Text style={styles.metricLabel}>Wind</Text>
                </View>
                <Text style={styles.metricVal}>
                  {formatWindSpeed(weather.current.windSpeedKmh, windSpeedUnit)}
                </Text>
                <Text style={styles.metricSub}>
                  Gusts{' '}
                  {weather.current.windGustsKmh !== null
                    ? formatWindSpeed(weather.current.windGustsKmh, windSpeedUnit)
                    : '—'}
                </Text>
              </AppCard>

              <AppCard style={styles.metricTile}>
                <View style={styles.metricTop}>
                  <AppIcon name="gauge" size="xs" color={theme.colors.primary} />
                  <Text style={styles.metricLabel}>Pressure</Text>
                </View>
                <Text style={styles.metricVal}>
                  {weather.current.pressureHpa !== null
                    ? `${Math.round(weather.current.pressureHpa)} hPa`
                    : '—'}
                </Text>
                <Text style={styles.metricSub}>
                  Cloud{' '}
                  {weather.current.cloudCoverPct !== null
                    ? `${weather.current.cloudCoverPct}%`
                    : '—'}
                </Text>
              </AppCard>

              <AppCard style={styles.metricTile}>
                <View style={styles.metricTop}>
                  <AppIcon name="eye" size="xs" color={theme.colors.info} />
                  <Text style={styles.metricLabel}>UV & Visibility</Text>
                </View>
                <Text style={styles.metricVal}>
                  UV {weather.current.uvIndex !== null ? weather.current.uvIndex.toFixed(1) : '—'}
                </Text>
                <Text style={styles.metricSub}>
                  Vis{' '}
                  {weather.current.visibilityMeters !== null
                    ? `${(weather.current.visibilityMeters / 1000).toFixed(1)} km`
                    : '—'}
                </Text>
              </AppCard>

              <AppCard style={styles.metricTile}>
                <View style={styles.metricTop}>
                  <AppIcon name="cloud-rain" size="xs" color={theme.colors.info} />
                  <Text style={styles.metricLabel}>Precipitation</Text>
                </View>
                <Text style={styles.metricVal}>
                  {weather.current.precipitationMm !== null
                    ? `${weather.current.precipitationMm.toFixed(1)} mm`
                    : '—'}
                </Text>
                <Text style={styles.metricSub}>
                  Rain Prob {weather.daily7d[0]?.precipitationProbabilityMaxPct ?? 0}%
                </Text>
              </AppCard>

              <AppCard style={styles.metricTile}>
                <View style={styles.metricTop}>
                  <AppIcon name="sun" size="xs" color={theme.colors.warning} />
                  <Text style={styles.metricLabel}>Daylight</Text>
                </View>
                <Text style={styles.metricVal}>
                  {weather.current.daylightDurationHours !== null
                    ? `${weather.current.daylightDurationHours.toFixed(1)} hrs`
                    : '—'}
                </Text>
                <Text style={styles.metricSub}>
                  {formatTimeShort(weather.current.sunrise)} –{' '}
                  {formatTimeShort(weather.current.sunset)}
                </Text>
              </AppCard>
            </View>

            <AppCard style={styles.sectionCard}>
              <MiniBarChart
                title="Next 24h Temperature Forecast"
                unit={`°${temperatureUnit}`}
                items={hourlyChartItems}
              />
            </AppCard>

            <SectionHeader title="Hourly Forecast" subtitle="Next 12 intervals" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.hourlyStrip}
            >
              {weather.hourly24h.slice(0, 12).map((h) => (
                <AppCard key={h.time} style={styles.hourlyCard}>
                  <Text style={styles.hourlyTime}>{formatTimeShort(h.time)}</Text>
                  <Text style={styles.hourlyTemp}>
                    {toDisplayTemp(h.temperatureC, temperatureUnit)}°
                  </Text>
                  <Text style={styles.hourlyCond} numberOfLines={1}>
                    {h.condition}
                  </Text>
                  <View style={styles.rainRow}>
                    <AppIcon name="droplets" size={11} color={theme.colors.info} />
                    <Text style={styles.hourlyRain}>
                      {h.precipitationProbabilityPct ?? 0}%
                    </Text>
                  </View>
                </AppCard>
              ))}
            </ScrollView>

            <SectionHeader
              title={
                weather.daily7d.length === 0
                  ? 'Daily Forecast'
                  : weather.daily7d.length < 7
                    ? `${weather.daily7d.length}-Day Forecast`
                    : '7-Day Forecast'
              }
              style={styles.dailyHeader}
            />
            <AppCard style={styles.sectionCard}>
              {weather.daily7d.length === 0 ? (
                <Text style={styles.mutedText}>Daily forecast unavailable.</Text>
              ) : (
                weather.daily7d.map((d, idx) => (
                  <View
                    key={d.date}
                    style={[
                      styles.dailyRow,
                      idx < weather.daily7d.length - 1 && styles.rowDivider,
                    ]}
                  >
                    <View style={styles.dailyLeft}>
                      <Text style={styles.dailyDate}>{d.date}</Text>
                      <Text style={styles.mutedText}>{d.condition}</Text>
                    </View>
                    <View style={styles.dailyRight}>
                      <View style={styles.rainRow}>
                        <AppIcon name="droplets" size={11} color={theme.colors.info} />
                        <Text style={styles.dailyRain}>
                          {d.precipitationProbabilityMaxPct ?? 0}% (
                          {(d.precipitationSumMm ?? 0).toFixed(1)} mm)
                        </Text>
                      </View>
                      <Text style={styles.dailyTemps}>
                        {toDisplayTemp(d.tempMinC, temperatureUnit)}° /{' '}
                        {toDisplayTemp(d.tempMaxC, temperatureUnit)}°
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </AppCard>

            <WeatherAttributionLink
              provider={weather.provider}
              attribution={weather.attribution}
              containerStyle={styles.attributionWrap}
              textStyle={styles.attributionText}
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    contentWrap: {
      padding: theme.spacing.md,
    },
    toolbarRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
      gap: theme.spacing.sm,
    },
    warnCard: {
      borderColor: theme.colors.warning + '66',
      backgroundColor: theme.colors.warningSoft,
      marginBottom: theme.spacing.md,
    },
    warnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    warnText: {
      flex: 1,
      color: theme.colors.warning,
      fontSize: theme.typography.fontSizes.xs,
      lineHeight: 18,
    },
    heroCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.lg,
    },
    heroHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
    },
    heroMainRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heroTempWrap: {
      flex: 1,
      paddingRight: theme.spacing.md,
    },
    heroTemp: {
      fontSize: 42,
      fontWeight: theme.typography.fontWeights.heavy,
      color: theme.colors.text,
      letterSpacing: -1,
    },
    conditionText: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
      marginTop: 2,
    },
    mutedText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 4,
    },
    heroIconCircle: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: theme.colors.infoSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    timestampText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      marginTop: theme.spacing.md,
    },
    metricsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      marginBottom: theme.spacing.sm,
    },
    metricTile: {
      width: '48.5%',
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
    },
    metricTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    metricLabel: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
    },
    metricVal: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    metricSub: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      marginTop: 2,
    },
    sectionCard: {
      marginBottom: theme.spacing.md,
      padding: theme.spacing.md,
    },
    hourlyStrip: {
      marginBottom: theme.spacing.md,
    },
    hourlyCard: {
      width: 100,
      padding: theme.spacing.sm,
      marginRight: theme.spacing.sm,
      alignItems: 'center',
    },
    hourlyTime: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeights.medium,
    },
    hourlyTemp: {
      fontSize: theme.typography.fontSizes.lg,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginVertical: 4,
    },
    hourlyCond: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    rainRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 4,
    },
    hourlyRain: {
      fontSize: 11,
      color: theme.colors.info,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    dailyHeader: {
      marginTop: theme.spacing.xs,
    },
    dailyRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
    },
    rowDivider: {
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    dailyLeft: {
      flex: 1,
    },
    dailyRight: {
      alignItems: 'flex-end',
    },
    dailyDate: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    dailyRain: {
      fontSize: 11,
      color: theme.colors.info,
    },
    dailyTemps: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginTop: 2,
    },
    attributionWrap: {
      marginTop: theme.spacing.xs,
      marginBottom: theme.spacing.lg,
    },
    attributionText: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      textAlign: 'center',
    },
  });

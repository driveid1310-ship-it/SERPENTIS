export type WindSpeedUnit = 'kmh' | 'ms';
export type TemperatureUnit = 'C' | 'F';

export interface EnvironmentalAlertSubscriptionPreferences {
  heatwave: boolean;
  heavyRainfall: boolean;
  poorAqi: boolean;
  extremeUv: boolean;
  waterlogging: boolean;
  thunderstorm: boolean;
  aqiThreshold: number;
}

export const DEFAULT_ALERT_PREFERENCES: EnvironmentalAlertSubscriptionPreferences = {
  heatwave: true,
  heavyRainfall: true,
  poorAqi: true,
  extremeUv: true,
  waterlogging: true,
  thunderstorm: true,
  aqiThreshold: 200,
};

export function convertWindSpeedFromKmh(kmh: number, unit: WindSpeedUnit): number {
  if (unit === 'ms') {
    return Number((kmh / 3.6).toFixed(1));
  }
  return Number(kmh.toFixed(1));
}

export function formatWindSpeed(kmh: number | null | undefined, unit: WindSpeedUnit): string {
  if (kmh === null || kmh === undefined || !Number.isFinite(kmh)) {
    return '—';
  }
  const value = convertWindSpeedFromKmh(kmh, unit);
  return `${value.toFixed(1)} ${unit === 'ms' ? 'm/s' : 'km/h'}`;
}

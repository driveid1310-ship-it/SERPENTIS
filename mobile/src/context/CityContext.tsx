import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EnvironmentalLocationContext } from '../types/environment';
import { AuthContext } from './AuthContext';
import * as envApi from '../api/environment';
import {
  DEFAULT_ALERT_PREFERENCES,
  type EnvironmentalAlertSubscriptionPreferences,
  type WindSpeedUnit,
} from '../utils/environmentalUnits';

const STORAGE_CITY_KEY = '@serpentis_selected_city';
const STORAGE_TEMP_UNIT_KEY = '@serpentis_temp_unit';
const STORAGE_WIND_UNIT_KEY = '@serpentis_wind_unit';
const STORAGE_ALERT_PREFS_KEY = '@serpentis_alert_prefs';

export const DEFAULT_PILOT_CITY: EnvironmentalLocationContext = {
  slug: 'badlapur-maharashtra',
  name: 'Badlapur',
  city: 'Badlapur',
  district: 'Thane',
  state: 'Maharashtra',
  locality: 'Badlapur Central',
  latitude: 19.1668,
  longitude: 73.2355,
};

interface CityContextValue {
  selectedCity: EnvironmentalLocationContext;
  temperatureUnit: 'C' | 'F';
  windSpeedUnit: WindSpeedUnit;
  alertPreferences: EnvironmentalAlertSubscriptionPreferences;
  preferencesSyncing: boolean;
  setSelectedCity: (city: EnvironmentalLocationContext) => Promise<void>;
  setTemperatureUnit: (unit: 'C' | 'F') => Promise<void>;
  setWindSpeedUnit: (unit: WindSpeedUnit) => Promise<void>;
  setAlertPreferences: (prefs: EnvironmentalAlertSubscriptionPreferences) => Promise<void>;
}

const CityContext = createContext<CityContextValue>({
  selectedCity: DEFAULT_PILOT_CITY,
  temperatureUnit: 'C',
  windSpeedUnit: 'kmh',
  alertPreferences: DEFAULT_ALERT_PREFERENCES,
  preferencesSyncing: false,
  setSelectedCity: async () => {},
  setTemperatureUnit: async () => {},
  setWindSpeedUnit: async () => {},
  setAlertPreferences: async () => {},
});

export function useCity() {
  return useContext(CityContext);
}

export function CityProvider({ children }: { children: React.ReactNode }) {
  const auth = useContext(AuthContext);
  const authenticatedUserId = auth?.user?.id ?? null;

  const [selectedCity, setSelectedCityState] =
    useState<EnvironmentalLocationContext>(DEFAULT_PILOT_CITY);
  const [temperatureUnit, setTemperatureUnitState] = useState<'C' | 'F'>('C');
  const [windSpeedUnit, setWindSpeedUnitState] = useState<WindSpeedUnit>('kmh');
  const [alertPreferences, setAlertPreferencesState] =
    useState<EnvironmentalAlertSubscriptionPreferences>(DEFAULT_ALERT_PREFERENCES);
  const [preferencesSyncing, setPreferencesSyncing] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [savedCityJson, savedUnit, savedWind, savedAlertPrefsJson] =
          await Promise.all([
            AsyncStorage.getItem(STORAGE_CITY_KEY),
            AsyncStorage.getItem(STORAGE_TEMP_UNIT_KEY),
            AsyncStorage.getItem(STORAGE_WIND_UNIT_KEY),
            AsyncStorage.getItem(STORAGE_ALERT_PREFS_KEY),
          ]);
        if (savedCityJson) {
          const parsed = JSON.parse(savedCityJson) as EnvironmentalLocationContext;
          if (parsed && parsed.slug && typeof parsed.latitude === 'number') {
            setSelectedCityState(parsed);
          }
        }
        if (savedUnit === 'F' || savedUnit === 'C') {
          setTemperatureUnitState(savedUnit);
        }
        if (savedWind === 'kmh' || savedWind === 'ms') {
          setWindSpeedUnitState(savedWind);
        }
        if (savedAlertPrefsJson) {
          const parsedPrefs = JSON.parse(
            savedAlertPrefsJson,
          ) as Partial<EnvironmentalAlertSubscriptionPreferences>;
          setAlertPreferencesState((prev) => ({ ...prev, ...parsedPrefs }));
        }
      } catch {
        // Keep Badlapur pilot default on storage failure
      }
    })();
  }, []);

  useEffect(() => {
    if (!authenticatedUserId) {
      return;
    }
    if (typeof envApi.getPreferencesRequest !== 'function') {
      return;
    }

    let isActive = true;
    (async () => {
      setPreferencesSyncing(true);
      try {
        const res = await envApi.getPreferencesRequest();
        if (!isActive || !res.success || !('data' in res) || !res.data?.preferences) {
          return;
        }
        const remote = res.data.preferences;
        if (remote.temperatureUnit === 'C' || remote.temperatureUnit === 'F') {
          setTemperatureUnitState(remote.temperatureUnit);
          AsyncStorage.setItem(STORAGE_TEMP_UNIT_KEY, remote.temperatureUnit).catch(() => {});
        }
        if (remote.windSpeedUnit === 'kmh' || remote.windSpeedUnit === 'ms') {
          setWindSpeedUnitState(remote.windSpeedUnit);
          AsyncStorage.setItem(STORAGE_WIND_UNIT_KEY, remote.windSpeedUnit).catch(() => {});
        }
        if (remote.alertPreferences) {
          const merged = { ...DEFAULT_ALERT_PREFERENCES, ...remote.alertPreferences };
          setAlertPreferencesState(merged);
          AsyncStorage.setItem(STORAGE_ALERT_PREFS_KEY, JSON.stringify(merged)).catch(() => {});
        }
        if (
          remote.primaryLocationSlug &&
          typeof envApi.resolveLocationRequest === 'function'
        ) {
          const locRes = await envApi.resolveLocationRequest({
            slug: remote.primaryLocationSlug,
          }).catch(() => null);
          if (isActive && locRes && locRes.success && 'data' in locRes && locRes.data?.location) {
            setSelectedCityState(locRes.data.location);
            AsyncStorage.setItem(
              STORAGE_CITY_KEY,
              JSON.stringify(locRes.data.location),
            ).catch(() => {});
          }
        }
      } catch {
        // Offline/transient error keeps local preferences active
      } finally {
        if (isActive) {
          setPreferencesSyncing(false);
        }
      }
    })();

    return () => {
      isActive = false;
    };
  }, [authenticatedUserId]);

  const syncRemotePreferenceUpdate = useCallback(
    async (payload: Partial<envApi.UserEnvironmentalPreferences>) => {
      if (!authenticatedUserId || typeof envApi.updatePreferencesRequest !== 'function') {
        return;
      }
      try {
        await envApi.updatePreferencesRequest(payload);
      } catch {
        // Local storage retains choice even if offline sync fails
      }
    },
    [authenticatedUserId],
  );

  const setSelectedCity = useCallback(
    async (city: EnvironmentalLocationContext) => {
      setSelectedCityState(city);
      try {
        await AsyncStorage.setItem(STORAGE_CITY_KEY, JSON.stringify(city));
      } catch {
        // non-fatal
      }
      await syncRemotePreferenceUpdate({ primaryLocationSlug: city.slug });
    },
    [syncRemotePreferenceUpdate],
  );

  const setTemperatureUnit = useCallback(
    async (unit: 'C' | 'F') => {
      setTemperatureUnitState(unit);
      try {
        await AsyncStorage.setItem(STORAGE_TEMP_UNIT_KEY, unit);
      } catch {
        // non-fatal
      }
      await syncRemotePreferenceUpdate({ temperatureUnit: unit });
    },
    [syncRemotePreferenceUpdate],
  );

  const setWindSpeedUnit = useCallback(
    async (unit: WindSpeedUnit) => {
      setWindSpeedUnitState(unit);
      try {
        await AsyncStorage.setItem(STORAGE_WIND_UNIT_KEY, unit);
      } catch {
        // non-fatal
      }
      await syncRemotePreferenceUpdate({ windSpeedUnit: unit });
    },
    [syncRemotePreferenceUpdate],
  );

  const setAlertPreferences = useCallback(
    async (prefs: EnvironmentalAlertSubscriptionPreferences) => {
      setAlertPreferencesState(prefs);
      try {
        await AsyncStorage.setItem(STORAGE_ALERT_PREFS_KEY, JSON.stringify(prefs));
      } catch {
        // non-fatal
      }
      await syncRemotePreferenceUpdate({ alertPreferences: prefs });
    },
    [syncRemotePreferenceUpdate],
  );

  return (
    <CityContext.Provider
      value={{
        selectedCity,
        temperatureUnit,
        windSpeedUnit,
        alertPreferences,
        preferencesSyncing,
        setSelectedCity,
        setTemperatureUnit,
        setWindSpeedUnit,
        setAlertPreferences,
      }}
    >
      {children}
    </CityContext.Provider>
  );
}

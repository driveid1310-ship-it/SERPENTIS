import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { themes, resolveThemeName, ThemeName, ThemeTokens } from '../theme/themes';

interface ThemeContextType {
  themeName: ThemeName;
  theme: ThemeTokens;
  isDark: boolean;
  setThemeName: (name: ThemeName) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  themeName: 'civicDark',
  theme: themes.civicDark,
  isDark: true,
  setThemeName: () => {},
  toggleTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [themeName, setThemeNameState] = useState<ThemeName>('civicDark');
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const loadTheme = async () => {
      try {
        const savedTheme = await AsyncStorage.getItem('@theme_name');
        if (savedTheme) {
          setThemeNameState(resolveThemeName(savedTheme));
        }
      } catch (e) {
        console.error('Failed to load theme', e);
      } finally {
        setIsLoaded(true);
      }
    };
    loadTheme();
  }, []);

  const setThemeName = useCallback(async (name: ThemeName) => {
    setThemeNameState(name);
    try {
      await AsyncStorage.setItem('@theme_name', name);
    } catch (e) {
      console.error('Failed to save theme', e);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeName = themeName === 'civicDark' ? 'civicLight' : 'civicDark';
    setThemeName(next);
  }, [themeName, setThemeName]);

  const value = useMemo<ThemeContextType>(
    () => ({
      themeName,
      theme: themes[themeName],
      isDark: themes[themeName].mode === 'dark',
      setThemeName,
      toggleTheme,
    }),
    [themeName, setThemeName, toggleTheme],
  );

  if (!isLoaded) {
    return null;
  }

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

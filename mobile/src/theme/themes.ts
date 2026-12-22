import Spacing, { type ThemeSpacing } from './spacing';
import Radius, { type ThemeRadius } from './radius';
import Typography, { type ThemeTypography } from './typography';
import { createShadows, type ThemeShadows } from './shadows';
import { AqiPalette } from './colors';

export type ThemeName = 'civicDark' | 'civicLight';

export const IconSizes = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
  hero: 44,
} as const;

export type ThemeIconSizes = typeof IconSizes;

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  card: string;
  tabBar: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  placeholder: string;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  primaryMuted: string;
  onPrimary: string;
  accent: string;
  accentSoft: string;
  border: string;
  borderStrong: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  error: string;
  errorSoft: string;
  danger: string;
  info: string;
  infoSoft: string;
  sos: string;
  white: string;
  overlay: string;
}

export interface ThemeTokens {
  name: string;
  description: string;
  mode: 'light' | 'dark';
  colors: ThemeColors;
  aqi: typeof AqiPalette;
  spacing: ThemeSpacing;
  radius: ThemeRadius;
  typography: ThemeTypography;
  shadows: ThemeShadows;
  iconSizes: ThemeIconSizes;
  graphics: {
    useGradients: boolean;
    useMapPatterns: boolean;
    useGlow: boolean;
    organicShapes: boolean;
  };
}

export const themes: Record<ThemeName, ThemeTokens> = {
  civicDark: {
    name: 'Midnight Civic',
    description: 'Deep navy & teal command-center palette for low-glare clarity',
    mode: 'dark',
    colors: {
      background: '#0B1220',
      surface: '#111B2E',
      surfaceElevated: '#17243C',
      surfaceMuted: '#0E1729',
      card: '#111B2E',
      tabBar: '#0D1626',
      text: '#F1F5F9',
      textSecondary: '#94A3B8',
      textTertiary: '#64748B',
      placeholder: '#64748B',
      primary: '#14B8A6',
      primaryDark: '#0D9488',
      primarySoft: 'rgba(20, 184, 166, 0.14)',
      primaryMuted: 'rgba(20, 184, 166, 0.14)',
      onPrimary: '#042F2E',
      accent: '#38BDF8',
      accentSoft: 'rgba(56, 189, 248, 0.14)',
      border: '#1E2D45',
      borderStrong: '#2C3F5E',
      success: '#22C55E',
      successSoft: 'rgba(34, 197, 94, 0.14)',
      warning: '#F59E0B',
      warningSoft: 'rgba(245, 158, 11, 0.14)',
      error: '#EF4444',
      errorSoft: 'rgba(239, 68, 68, 0.14)',
      danger: '#EF4444',
      info: '#38BDF8',
      infoSoft: 'rgba(56, 189, 248, 0.14)',
      sos: '#DC2626',
      white: '#FFFFFF',
      overlay: 'rgba(6, 10, 20, 0.72)',
    },
    aqi: AqiPalette,
    spacing: Spacing,
    radius: Radius,
    typography: Typography,
    shadows: createShadows('dark'),
    iconSizes: IconSizes,
    graphics: {
      useGradients: false,
      useMapPatterns: false,
      useGlow: false,
      organicShapes: false,
    },
  },
  civicLight: {
    name: 'Daylight Civic',
    description: 'Crisp slate-white & deep teal palette for outdoor readability',
    mode: 'light',
    colors: {
      background: '#F4F7FB',
      surface: '#FFFFFF',
      surfaceElevated: '#F8FAFC',
      surfaceMuted: '#EDF2F7',
      card: '#FFFFFF',
      tabBar: '#FFFFFF',
      text: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#64748B',
      placeholder: '#94A3B8',
      primary: '#0F766E',
      primaryDark: '#115E59',
      primarySoft: '#E6F6F4',
      primaryMuted: '#E6F6F4',
      onPrimary: '#FFFFFF',
      accent: '#0284C7',
      accentSoft: '#E0F2FE',
      border: '#E2E8F0',
      borderStrong: '#CBD5E1',
      success: '#16A34A',
      successSoft: '#DCFCE7',
      warning: '#D97706',
      warningSoft: '#FEF3C7',
      error: '#DC2626',
      errorSoft: '#FEE2E2',
      danger: '#DC2626',
      info: '#0284C7',
      infoSoft: '#E0F2FE',
      sos: '#DC2626',
      white: '#FFFFFF',
      overlay: 'rgba(15, 23, 42, 0.45)',
    },
    aqi: AqiPalette,
    spacing: Spacing,
    radius: Radius,
    typography: Typography,
    shadows: createShadows('light'),
    iconSizes: IconSizes,
    graphics: {
      useGradients: false,
      useMapPatterns: false,
      useGlow: false,
      organicShapes: false,
    },
  },
};

export function resolveThemeName(raw: string | null | undefined): ThemeName {
  if (raw === 'civicLight') {
    return 'civicLight';
  }
  return 'civicDark';
}

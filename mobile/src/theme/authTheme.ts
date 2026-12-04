import { themes, Spacing, Typography, Radius, Shadows } from './index';

const dark = themes.civicDark;

export const authTheme = {
  colors: {
    ...dark.colors,
    glass: dark.colors.surface,
    glassBorder: dark.colors.border,
    accentMuted: dark.colors.primarySoft,
    textPrimary: dark.colors.text,
    errorMuted: dark.colors.errorSoft,
  },
  spacing: Spacing,
  typography: Typography,
  radius: Radius,
  shadows: Shadows,
};

export default authTheme;

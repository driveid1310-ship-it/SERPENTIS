import Colors from './colors';
import Spacing from './spacing';
import Typography from './typography';
import Radius from './radius';
import Shadows from './shadows';
import { themes, resolveThemeName, IconSizes, type ThemeName, type ThemeTokens, type ThemeColors } from './themes';

export const theme = {
  colors: Colors,
  spacing: Spacing,
  typography: Typography,
  radius: Radius,
  shadows: Shadows,
  iconSizes: IconSizes,
};

export default theme;

export {
  Colors,
  Spacing,
  Typography,
  Radius,
  Shadows,
  IconSizes,
  themes,
  resolveThemeName,
};

export type { ThemeName, ThemeTokens, ThemeColors };

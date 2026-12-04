import type { ViewStyle } from 'react-native';

export interface ThemeShadows {
  none: ViewStyle;
  sm: ViewStyle;
  md: ViewStyle;
  lg: ViewStyle;
}

export const createShadows = (mode: 'light' | 'dark'): ThemeShadows => ({
  none: {},
  sm: {
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: mode === 'dark' ? 0.25 : 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: mode === 'dark' ? 0.32 : 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  lg: {
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: mode === 'dark' ? 0.4 : 0.12,
    shadowRadius: 18,
    elevation: 6,
  },
});

const Shadows = createShadows('dark');
export default Shadows;

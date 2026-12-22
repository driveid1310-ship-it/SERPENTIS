const Typography = {
  fontFamily: 'System',
  display: 34,
  h1: 28,
  h2: 22,
  h3: 18,
  title: 18,
  subtitle: 15,
  body: 15,
  caption: 13,
  label: 11,
  tiny: 11,

  fontSizes: {
    xs: 12,
    sm: 13,
    md: 15,
    lg: 18,
    xl: 22,
    xxl: 28,
    display: 34,
  },

  fontWeights: {
    normal: '400',
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    heavy: '800',
  },
} as const;

export type ThemeTypography = typeof Typography;
export default Typography;

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import type { ThemeTokens } from '../../theme/themes';

export interface MiniBarItem {
  label: string;
  value: number | null;
  color?: string;
}

interface MiniBarChartProps {
  title: string;
  unit: string;
  items: MiniBarItem[];
  emptyMessage?: string;
}

export default function MiniBarChart({
  title,
  unit,
  items,
  emptyMessage = 'No data available for chart.',
}: MiniBarChartProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const validValues = items
    .map((i) => i.value)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (validValues.length === 0) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.emptyText}>{emptyMessage}</Text>
      </View>
    );
  }

  const maxVal = Math.max(...validValues, 1);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.unitBadge}>
          <Text style={styles.unitLabel}>{unit}</Text>
        </View>
      </View>
      <View style={styles.barsRow}>
        {items.map((item, index) => {
          const v = item.value;
          const heightPct =
            v !== null && Number.isFinite(v)
              ? Math.max(10, Math.round((Math.max(0, v) / maxVal) * 100))
              : 0;
          return (
            <View key={`${item.label}-${index}`} style={styles.barCol}>
              <Text style={styles.valueLabel}>
                {v !== null && Number.isFinite(v) ? Math.round(v) : '—'}
              </Text>
              <View style={styles.barTrack}>
                {v !== null ? (
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${heightPct}%`,
                        backgroundColor: item.color || theme.colors.primary,
                      },
                    ]}
                  />
                ) : null}
              </View>
              <Text style={styles.axisLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    container: {
      paddingVertical: theme.spacing.xs,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.md,
    },
    title: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    unitBadge: {
      backgroundColor: theme.colors.surfaceMuted,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: theme.radius.round,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    unitLabel: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
    },
    emptyText: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      paddingVertical: theme.spacing.md,
    },
    barsRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      height: 124,
      gap: 6,
    },
    barCol: {
      flex: 1,
      alignItems: 'center',
      height: '100%',
      justifyContent: 'flex-end',
    },
    valueLabel: {
      fontSize: 11,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginBottom: 4,
    },
    barTrack: {
      width: '68%',
      height: 76,
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.sm,
      justifyContent: 'flex-end',
      overflow: 'hidden',
    },
    barFill: {
      width: '100%',
      borderRadius: theme.radius.sm,
    },
    axisLabel: {
      fontSize: 11,
      color: theme.colors.textTertiary,
      marginTop: 6,
    },
  });

import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { resolveThemeName, themes } from '../src/theme/themes';
import AppButton from '../src/components/Button/AppButton';
import IconButton from '../src/components/Button/IconButton';
import AppCard from '../src/components/Card/AppCard';
import AppInput from '../src/components/Input/AppInput';
import EmptyState from '../src/components/Feedback/EmptyState';
import ErrorState from '../src/components/Feedback/ErrorState';
import { StatusBadge } from '../src/components/Status/StatusIndicator';
import ConfirmDialog from '../src/components/Dialog/ConfirmDialog';
import ThemeScreen from '../src/screens/ThemeScreen';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

const mockNav = {
  goBack: jest.fn(),
  navigate: jest.fn(),
} as any;

const mockRoute = { key: 'theme', name: 'Theme', params: undefined } as any;

describe('SERPENTIS Design System & Components', () => {
  it('resolves legacy theme names safely and supports light & dark themes', () => {
    expect(resolveThemeName('futuristic')).toBe('civicDark');
    expect(resolveThemeName('darkTech')).toBe('civicDark');
    expect(resolveThemeName('civicLight')).toBe('civicLight');
    expect(themes.civicDark.mode).toBe('dark');
    expect(themes.civicLight.mode).toBe('light');
  });

  it('renders core UI components cleanly under ThemeProvider', async () => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <AppCard elevation="md">
            <StatusBadge label="Active" tone="primary" dot />
            <AppInput label="City" placeholder="Search city" value="" onChangeText={() => {}} />
            <AppButton label="Submit" onPress={() => {}} />
            <IconButton icon="bell" onPress={() => {}} accessibilityLabel="Bell" badgeCount={3} />
            <EmptyState title="Empty" description="No records" />
            <ErrorState message="Failed" onRetry={() => {}} />
            <ConfirmDialog
              visible
              title="Confirm Action"
              message="Proceed?"
              onConfirm={() => {}}
              onCancel={() => {}}
            />
          </AppCard>
        </ThemeProvider>,
      );
    });
    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('Submit');
    expect(json).toContain('Active');
    expect(json).toContain('Confirm Action');
  });

  it('switches themes via ThemeContext and renders ThemeScreen', async () => {
    let capturedToggle: (() => void) | null = null;
    let capturedMode = '';

    function Probe() {
      const { theme, toggleTheme } = useTheme();
      capturedToggle = toggleTheme;
      capturedMode = theme.mode;
      return null;
    }

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider>
          <Probe />
          <ThemeScreen navigation={mockNav} route={mockRoute} />
        </ThemeProvider>,
      );
    });

    expect(capturedMode).toBe('dark');
    await act(async () => {
      capturedToggle?.();
    });
    expect(capturedMode).toBe('light');
    expect(JSON.stringify(tree!.toJSON())).toContain('Midnight Civic');
    expect(JSON.stringify(tree!.toJSON())).toContain('Daylight Civic');
  });
});


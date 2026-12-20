import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { resolveThemeName, themes } from '../src/theme/themes';
import AppButton from '../src/components/Button/AppButton';
import IconButton from '../src/components/Button/IconButton';
import { ButtonGroup, StickyActionBar } from '../src/components/Button/ButtonGroup';
import ChoiceChip from '../src/components/Button/ChoiceChip';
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

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 24, right: 0, bottom: 16, left: 0 },
};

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
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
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
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });
    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('Submit');
    expect(json).toContain('Active');
    expect(json).toContain('Confirm Action');
  });

  it('renders all button variants, ChoiceChip, ButtonGroup, StickyActionBar in dark and light themes', async () => {
    const onPrimaryPress = jest.fn();
    const onDisabledPress = jest.fn();
    const onLoadingPress = jest.fn();
    let switchToLight: (() => void) | null = null;
    let currentSurfaceBg = '';

    function Harness() {
      const { theme, setThemeName } = useTheme();
      switchToLight = () => setThemeName('civicLight');
      currentSurfaceBg = theme.colors.background;
      return (
        <>
          <AppButton testID="btn-primary" label="Primary" onPress={onPrimaryPress} variant="primary" size="md" />
          <AppButton label="Secondary" onPress={onPrimaryPress} variant="secondary" size="sm" />
          <AppButton label="Outline" onPress={onPrimaryPress} variant="outline" size="md" />
          <AppButton label="Tertiary" onPress={onPrimaryPress} variant="tertiary" size="sm" />
          <AppButton label="Ghost" onPress={onPrimaryPress} variant="ghost" size="sm" />
          <AppButton label="Danger" onPress={onPrimaryPress} variant="danger" size="md" />
          <AppButton label="Destructive" onPress={onPrimaryPress} variant="destructive" size="md" />
          <AppButton testID="btn-disabled" label="Disabled" onPress={onDisabledPress} disabled />
          <AppButton
            testID="btn-loading"
            label="Save"
            loadingLabel="Saving..."
            onPress={onLoadingPress}
            loading
          />
          <IconButton
            testID="icon-btn"
            icon="navigation"
            variant="primary"
            shape="rounded"
            active
            onPress={onPrimaryPress}
            accessibilityLabel="Recenter map"
          />
          <ChoiceChip
            testID="chip-aqi"
            label="Air Quality"
            selected
            onPress={onPrimaryPress}
            size="sm"
          />
          <StickyActionBar>
            <ButtonGroup direction="row" spacing="sm">
              <AppButton label="Cancel" variant="secondary" onPress={onPrimaryPress} fullWidth={false} />
              <AppButton label="Confirm" variant="primary" onPress={onPrimaryPress} fullWidth={false} />
            </ButtonGroup>
          </StickyActionBar>
        </>
      );
    }

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <ThemeProvider>
            <Harness />
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });

    expect(currentSurfaceBg).toBe(themes.civicDark.colors.background);
    const jsonDark = JSON.stringify(tree!.toJSON());
    expect(jsonDark).toContain('Primary');
    expect(jsonDark).toContain('Destructive');
    expect(jsonDark).toContain('Saving...');
    expect(jsonDark).toContain('Air Quality');

    // Verify duplicate-tap & disabled guards on rendered Pressables
    const primaryBtn = tree!.root.findByProps({ testID: 'btn-primary', accessibilityRole: 'button' });
    const disabledBtn = tree!.root.findByProps({ testID: 'btn-disabled', accessibilityRole: 'button' });
    const loadingBtn = tree!.root.findByProps({ testID: 'btn-loading', accessibilityRole: 'button' });
    const chip = tree!.root.findByProps({ testID: 'chip-aqi', accessibilityRole: 'button' });

    expect(chip.props.accessibilityState).toEqual({ selected: true, disabled: false });
    expect(loadingBtn.props.disabled).toBe(true);
    expect(disabledBtn.props.disabled).toBe(true);

    await act(async () => {
      primaryBtn.props.onPress();
      disabledBtn.props.onPress();
      loadingBtn.props.onPress();
    });
    expect(onPrimaryPress).toHaveBeenCalledTimes(1);
    expect(onDisabledPress).not.toHaveBeenCalled();
    expect(onLoadingPress).not.toHaveBeenCalled();

    // Switch to civicLight and re-verify light theme rendering
    await act(async () => {
      switchToLight?.();
    });
    expect(currentSurfaceBg).toBe(themes.civicLight.colors.background);
    expect(JSON.stringify(tree!.toJSON())).toContain(themes.civicLight.colors.primary);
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


import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/context/ThemeContext';
import { CityProvider } from '../src/context/CityContext';
import LoginScreen from '../src/screens/LoginScreen';
import ReportIssueScreen from '../src/screens/ReportIssueScreen';
import * as ImagePicker from 'react-native-image-picker';
import * as reportService from '../src/services/reportService';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('react-native-keychain', () => ({
  setGenericPassword: jest.fn(async () => true),
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
}));

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ didCancel: true })),
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));

const mockLogin = jest.fn();
jest.mock('../src/hooks/useAuth', () => ({
  useAuth: () => ({
    login: mockLogin,
    user: { _id: 'u1', fullName: 'Citizen One', email: 'citizen@example.com' },
    refreshUser: jest.fn(),
  }),
}));

const mockAddReport = jest.fn();
jest.mock('../src/hooks/useReports', () => ({
  useReports: () => ({
    addReport: mockAddReport,
    isSubmitting: false,
  }),
}));

jest.mock('../src/hooks/useLocation', () => ({
  useLocation: () => ({
    location: { type: 'Point', coordinates: [73.2355, 19.1668] },
    status: 'available',
    errorType: null,
    message: null,
    isWatching: false,
    canOpenSettings: false,
    requestLocation: jest.fn(),
    clearLocation: jest.fn(),
    openLocationSettings: jest.fn(),
  }),
}));

describe('Phase 8 Navigation, Form Error States & Maestro E2E Contracts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('validates empty login credentials, handles API failure cleanly, navigates to Signup/ForgotPassword, and resets on success', async () => {
    const navigation = {
      navigate: jest.fn(),
      reset: jest.fn(),
      goBack: jest.fn(),
    } as any;

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <LoginScreen navigation={navigation} />
        </ThemeProvider>,
      );
    });

    const signInButton = tree!.root.findByProps({ label: 'Sign In' });
    await act(async () => {
      await signInButton.props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Email and password are required.');
    expect(mockLogin).not.toHaveBeenCalled();

    const forgotBtn = tree!.root.findByProps({ accessibilityLabel: 'Forgot Password' });
    act(() => {
      forgotBtn.props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPassword');

    const createAccountBtn = tree!.root.findByProps({ label: 'Create Account' });
    act(() => {
      createAccountBtn.props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('Signup');

    const emailInput = tree!.root.findByProps({ placeholder: 'you@example.com' });
    const passInput = tree!.root.findByProps({ placeholder: 'Enter your password' });
    act(() => {
      emailInput.props.onChangeText('citizen@example.com');
      passInput.props.onChangeText('Secret123!');
    });

    mockLogin.mockRejectedValueOnce(new Error('Invalid credentials'));
    await act(async () => {
      await tree!.root.findByProps({ label: 'Sign In' }).props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Invalid credentials');

    mockLogin.mockResolvedValueOnce(undefined);
    await act(async () => {
      await tree!.root.findByProps({ label: 'Sign In' }).props.onPress();
    });
    expect(navigation.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Home' }],
    });
  });

  it('handles ReportIssueScreen photo preview/removal and surfaces upload failures without silently dropping errors', async () => {
    const navigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    } as any;

    (ImagePicker.launchImageLibrary as jest.Mock).mockResolvedValueOnce({
      assets: [
        {
          uri: 'file:///storage/emulated/0/DCIM/evidence.jpg',
          type: 'image/jpeg',
          fileName: 'evidence.jpg',
          fileSize: 204800,
        },
      ],
    });

    const uploadSpy = jest
      .spyOn(reportService, 'uploadReportImage')
      .mockRejectedValueOnce(
        new reportService.ReportImageUploadError('Cloudinary upload service unavailable.', {
          code: 'IMAGE_UPLOAD_UNCONFIGURED',
          isUnavailable: true,
        }),
      );

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <CityProvider>
            <ReportIssueScreen navigation={navigation} />
          </CityProvider>
        </ThemeProvider>,
      );
    });

    const galleryBtn = tree!.root.findByProps({ label: 'Gallery' });
    await act(async () => {
      await galleryBtn.props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Selected report photo');

    const potholeChip = tree!.root.findByProps({ label: 'Pothole' });
    const mediumLabelNode = tree!.root.findAll(
      (node) => node.props?.children === 'Medium',
    )[0];
    let mediumPressable: TestRenderer.ReactTestInstance | null = mediumLabelNode ?? null;
    while (mediumPressable && typeof mediumPressable.props?.onPress !== 'function') {
      mediumPressable = mediumPressable.parent;
    }
    const descInput = tree!.root.findByProps({
      placeholder: 'Describe what happened, exact landmark, and any immediate hazards...',
    });
    act(() => {
      potholeChip.props.onPress();
      mediumPressable!.props.onPress();
      descInput.props.onChangeText('Overflowing storm drain near station east gate');
    });

    const submitBtn = tree!.root.findByProps({ label: 'Submit Report' });
    await act(async () => {
      await submitBtn.props.onPress();
    });
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(mockAddReport).not.toHaveBeenCalled();

    const jsonStr = JSON.stringify(tree!.toJSON());
    expect(jsonStr).toContain('Cloudinary upload service unavailable.');

    const removeBtn = tree!.root.findByProps({ label: 'Remove photo' });
    act(() => {
      removeBtn.props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).not.toContain('Selected report photo');
    uploadSpy.mockRestore();
  });

  it('ships valid Maestro smoke flows targeting real verified screen copy', () => {
    const maestroDir = path.resolve(__dirname, '../.maestro');
    const config = fs.readFileSync(path.join(maestroDir, 'config.yaml'), 'utf8');
    const flow1 = fs.readFileSync(path.join(maestroDir, '01-auth-and-onboarding.yaml'), 'utf8');
    const flow2 = fs.readFileSync(path.join(maestroDir, '02-environment-and-map.yaml'), 'utf8');
    const flow3 = fs.readFileSync(path.join(maestroDir, '03-report-and-sos-flow.yaml'), 'utf8');

    expect(config).toContain('appId: com.serpentis.app');
    expect(flow1).toContain('Welcome Back');
    expect(flow1).toContain('Reset Password');
    expect(flow1).toContain('Create Account');
    expect(flow2).toContain('Weather Intelligence');
    expect(flow2).toContain('Air Quality (CPCB NAQI)');
    expect(flow2).toContain('Climate & Risk Alerts');
    expect(flow3).toContain('Report civic or environmental issue');
    expect(flow3).toContain('Emergency Helplines (India)');
  });
});

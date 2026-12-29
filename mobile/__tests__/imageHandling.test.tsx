import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { FlatList, Image } from 'react-native';
import { ThemeProvider } from '../src/context/ThemeContext';
import SafeImage from '../src/components/Media/SafeImage';
import ReportDetailsScreen from '../src/screens/ReportDetailsScreen';
import ProfileScreen from '../src/screens/ProfileScreen';
import { normalizeImageUri } from '../src/utils/imageUrl';
import {
  ReportImageUploadError,
  uploadReportImage,
} from '../src/services/reportService';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

jest.mock('react-native-keychain', () => ({
  setGenericPassword: jest.fn(async () => true),
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
}));

const mockUploadReportImageRequest = jest.fn();
jest.mock('../src/api/reports', () => ({
  uploadReportImageRequest: (...args: unknown[]) =>
    mockUploadReportImageRequest(...args),
  createReportRequest: jest.fn(),
  getAllReportsRequest: jest.fn(),
  getNearbyReportsRequest: jest.fn(),
  upvoteReportRequest: jest.fn(),
  toggleObservationRequest: jest.fn(),
  removeUpvoteRequest: jest.fn(),
  getReportByIdRequest: jest.fn(),
  getCommentsRequest: jest.fn(),
  createCommentRequest: jest.fn(),
}));

const mockUseReportDetails = jest.fn();
jest.mock('../src/hooks/useReportDetails', () => ({
  useReportDetails: (...args: unknown[]) => mockUseReportDetails(...args),
}));

const mockUseAuth = jest.fn();
jest.mock('../src/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('../src/api/groups', () => ({
  getMyGroupsRequest: jest.fn(async () => []),
}));

jest.mock('../src/services/socket', () => ({
  initSocket: jest.fn(async () => null),
}));

const flushMicrotasks = async (ticks = 6) => {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
  }
};

describe('SERPENTIS Image Upload, Normalization, Error & Fallback Handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: {
        id: 'u-1',
        fullName: 'Atharva Citizen',
        email: 'citizen@example.org',
        role: 'citizen',
        trustScore: 40,
        profilePicture: 'https://res.cloudinary.com/demo/image/upload/avatar.jpg',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      logout: jest.fn(),
      refreshUser: jest.fn(),
    });
  });

  it('normalizes remote/Cloudinary URLs and rejects unsafe or invalid image URIs', () => {
    expect(
      normalizeImageUri('  http://res.cloudinary.com/demo/image/upload/a.jpg  '),
    ).toBe('https://res.cloudinary.com/demo/image/upload/a.jpg');
    expect(
      normalizeImageUri('https://example.com/photo.png'),
    ).toBe('https://example.com/photo.png');
    expect(normalizeImageUri('')).toBeNull();
    expect(normalizeImageUri('   ')).toBeNull();
    expect(normalizeImageUri('javascript:alert(1)')).toBeNull();
    expect(normalizeImageUri('file:///tmp/photo.jpg')).toBeNull();
    expect(
      normalizeImageUri('file:///tmp/photo.jpg', { allowLocal: true }),
    ).toBe('file:///tmp/photo.jpg');
  });

  it('handles Android image/jpg MIME alias, empty asset.type, and 503 unconfigured Cloudinary errors', async () => {
    mockUploadReportImageRequest.mockResolvedValueOnce({
      success: true,
      data: { url: 'https://res.cloudinary.com/demo/image/upload/report.jpg' },
    });

    const uploadedUrl = await uploadReportImage({
      uri: 'file:///data/user/0/com.serpentis.app/cache/photo.jpg',
      type: 'image/jpg',
      fileName: 'photo.jpg',
    });
    expect(uploadedUrl).toBe(
      'https://res.cloudinary.com/demo/image/upload/report.jpg',
    );
    expect(mockUploadReportImageRequest).toHaveBeenCalledTimes(1);

    mockUploadReportImageRequest.mockResolvedValueOnce({
      success: true,
      data: { url: 'https://res.cloudinary.com/demo/image/upload/fallback.png' },
    });
    const extFallbackUrl = await uploadReportImage({
      uri: 'content://media/external/images/media/12',
      type: '',
      fileName: 'evidence.PNG',
    });
    expect(extFallbackUrl).toBe(
      'https://res.cloudinary.com/demo/image/upload/fallback.png',
    );

    mockUploadReportImageRequest.mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 503,
        data: {
          success: false,
          code: 'IMAGE_UPLOAD_UNCONFIGURED',
          message:
            'Image upload is unavailable because Cloudinary storage is not configured on the server.',
        },
      },
    });

    try {
      await uploadReportImage({
        uri: 'file:///tmp/photo.jpg',
        type: 'image/jpeg',
        fileName: 'photo.jpg',
      });
      throw new Error('Expected uploadReportImage to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ReportImageUploadError);
      const uploadErr = err as ReportImageUploadError;
      expect(uploadErr.isUnavailable).toBe(true);
      expect(uploadErr.message).toContain('Cloudinary');
    }

    expect(mockUploadReportImageRequest).toHaveBeenCalledTimes(3);
  });

  it('rejects >5MB images, resolves URI extension fallback, and upgrades http Cloudinary upload URLs', async () => {
    await expect(
      uploadReportImage({
        uri: 'content://media/external/images/media/99',
        type: 'image/jpeg',
        fileName: 'huge.jpg',
        fileSize: 6 * 1024 * 1024,
      }),
    ).rejects.toThrow('smaller than 5 MB');

    mockUploadReportImageRequest.mockResolvedValueOnce({
      success: true,
      data: { url: 'http://res.cloudinary.com/demo/image/upload/upgraded.webp' },
    });
    const uriFallbackUrl = await uploadReportImage({
      uri: 'file:///data/user/0/com.serpentis.app/cache/photo%20name.webp?v=1',
      type: '',
      fileName: '',
    });
    expect(uriFallbackUrl).toBe(
      'https://res.cloudinary.com/demo/image/upload/upgraded.webp',
    );
    expect(mockUploadReportImageRequest).toHaveBeenCalledTimes(1);
  });

  it('shows SafeImage fallback on error, supports retry, and resets error state when URI changes', async () => {
    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <SafeImage
            uri="https://res.cloudinary.com/demo/image/upload/broken.jpg"
            showRetryOnError
          />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    // Trigger load failure
    const imgNode = tree!.root.findByType(Image);
    act(() => {
      imgNode.props.onError();
    });

    expect(JSON.stringify(tree!.toJSON())).toContain('Image unavailable');
    const retryBtn = tree!.root.findByProps({
      accessibilityLabel: 'Retry loading image',
    });
    act(() => {
      retryBtn.props.onPress();
    });
    // Retry restores <Image> attempt
    expect(tree!.root.findAllByType(Image)).toHaveLength(1);

    // Fail again, then switch URI -> stale error state must reset
    act(() => {
      tree!.root.findByType(Image).props.onError();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Image unavailable');

    await act(async () => {
      tree!.update(
        <ThemeProvider>
          <SafeImage
            uri="https://res.cloudinary.com/demo/image/upload/next.jpg"
            showRetryOnError
          />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });
    expect(tree!.root.findAllByType(Image)).toHaveLength(1);
    expect(JSON.stringify(tree!.toJSON())).not.toContain('Image unavailable');
  });

  it('renders ReportDetailsScreen image fallback cleanly when report photo fails to load', async () => {
    mockUseReportDetails.mockReturnValue({
      report: {
        _id: 'rep-1',
        title: 'Overflowing drain near station',
        description: 'Stormwater drain blocked with plastic waste.',
        category: 'drainage-blockage',
        status: 'pending',
        priority: 'high',
        images: ['https://res.cloudinary.com/demo/image/upload/missing.jpg'],
        location: { type: 'Point', coordinates: [73.2355, 19.1668] },
        upvotes: [],
        personallyObserved: [],
        createdAt: new Date().toISOString(),
      },
      comments: [],
      status: 'success',
      errorMessage: null,
      isPostingComment: false,
      commentError: null,
      isUpvoted: false,
      isObserved: false,
      retry: jest.fn(),
      submitComment: jest.fn(),
      toggleUpvote: jest.fn(),
      toggleObservation: jest.fn(),
      changeStatus: jest.fn(),
    });

    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <ReportDetailsScreen
            navigation={{ goBack: jest.fn(), navigate: jest.fn() } as any}
            route={{ key: 'rd', name: 'ReportDetails', params: { reportId: 'rep-1' } } as any}
          />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    const flatList = tree!.root.findByType(FlatList);
    let headerTree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      headerTree = TestRenderer.create(
        <ThemeProvider>{flatList.props.ListHeaderComponent()}</ThemeProvider>,
      );
      await flushMicrotasks();
    });

    const imageEl = headerTree!.root.findByType(Image);
    act(() => {
      imageEl.props.onError();
    });

    const rendered = JSON.stringify(headerTree!.toJSON());
    expect(rendered).toContain('Image unavailable');
  });

  it('falls back to user initial on ProfileScreen when avatar fetch fails and recovers on URL update', async () => {
    const mockNav = { goBack: jest.fn(), navigate: jest.fn(), reset: jest.fn() } as any;
    let tree: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <ThemeProvider>
          <ProfileScreen navigation={mockNav} />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    const avatarImg = tree!.root.findByType(Image);
    act(() => {
      avatarImg.props.onError();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('"A"');

    mockUseAuth.mockReturnValue({
      user: {
        id: 'u-1',
        fullName: 'Atharva Citizen',
        email: 'citizen@example.org',
        role: 'citizen',
        trustScore: 40,
        profilePicture: 'https://res.cloudinary.com/demo/image/upload/new-avatar.jpg',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      logout: jest.fn(),
      refreshUser: jest.fn(),
    });

    await act(async () => {
      tree!.update(
        <ThemeProvider>
          <ProfileScreen navigation={mockNav} />
        </ThemeProvider>,
      );
      await flushMicrotasks();
    });

    expect(tree!.root.findAllByType(Image)).toHaveLength(1);
  });
});

import React from 'react';
import { Alert, FlatList } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../src/context/ThemeContext';
import { CityProvider } from '../src/context/CityContext';
import { AuthContext } from '../src/context/AuthContext';
import ReportDetailsScreen from '../src/screens/ReportDetailsScreen';
import EnvironmentalAlertsScreen from '../src/screens/EnvironmentalAlertsScreen';
import ContributionHistoryScreen from '../src/screens/ContributionHistoryScreen';
import LeaderboardScreen from '../src/screens/LeaderboardScreen';
import CitySelectorScreen from '../src/screens/CitySelectorScreen';
import GroupDetailsScreen from '../src/screens/GroupDetailsScreen';
import HomeScreen from '../src/screens/HomeScreen';
import ProfileScreen from '../src/screens/ProfileScreen';
import * as envApi from '../src/api/environment';
import * as reportsApi from '../src/api/reports';
import * as usersApi from '../src/api/users';
import * as groupsApi from '../src/api/groups';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => {
      cb();
    }, [cb]);
  },
}));

jest.mock('../src/api/environment', () => ({
  getAlertsRequest: jest.fn(),
  getAlertHistoryRequest: jest.fn(),
  listLocationsRequest: jest.fn(),
  getUnifiedOverviewRequest: jest.fn(),
}));

jest.mock('../src/api/reports', () => ({
  getReportByIdRequest: jest.fn(),
  getCommentsRequest: jest.fn(),
  createCommentRequest: jest.fn(),
  upvoteReportRequest: jest.fn(),
  removeUpvoteRequest: jest.fn(),
  toggleObservationRequest: jest.fn(),
  updateReportRequest: jest.fn(),
  updateReportStatusModeratorRequest: jest.fn(),
  updateReportPriorityModeratorRequest: jest.fn(),
  deleteReportRequest: jest.fn(),
  getTrendingReportsRequest: jest.fn(async () => ({ success: true, data: { reports: [] } })),
  getRecentReportsRequest: jest.fn(async () => ({ success: true, data: { reports: [] } })),
}));

jest.mock('../src/api/users', () => ({
  getMyContributionsRequest: jest.fn(),
  getLeaderboardRequest: jest.fn(),
}));

jest.mock('../src/api/notifications', () => ({
  getNotificationsRequest: jest.fn(async () => ({
    success: true,
    data: { notifications: [] },
  })),
  markNotificationReadRequest: jest.fn(),
  markAllNotificationsReadRequest: jest.fn(),
}));

jest.mock('../src/api/groups', () => ({
  getMyGroupsRequest: jest.fn(async () => []),
  getGroupDetailsRequest: jest.fn(),
  joinGroupRequest: jest.fn(),
  leaveGroupRequest: jest.fn(),
}));

const mockNav = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
} as any;

const mockRoute = { key: 'test', name: 'ReportDetails', params: { reportId: 'rep-1' } } as any;

function wrapWithAuth(user: any, ui: React.ReactNode) {
  return (
    <ThemeProvider>
      <CityProvider>
        <AuthContext.Provider
          value={{
            user,
            token: 'test-token',
            loading: false,
            isAuthenticated: Boolean(user),
            login: jest.fn(),
            register: jest.fn(),
            logout: jest.fn(),
            refreshUser: jest.fn(async () => undefined),
          }}
        >
          {ui}
        </AuthContext.Provider>
      </CityProvider>
    </ThemeProvider>
  );
}

describe('Phase 1 Regression: Report Lifecycle, Error States & Trust Score Consistency', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('hides moderator status controls from ordinary report creator and exposes Edit/Delete controls instead', async () => {
    (reportsApi.getReportByIdRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        report: {
          _id: 'rep-1',
          title: 'Broken street drain cover',
          description: 'Cover near market road collapsed.',
          category: 'drainage-blockage',
          status: 'pending',
          priority: 'medium',
          images: [],
          location: { type: 'Point', coordinates: [73.2355, 19.1668] },
          upvotes: [],
          personallyObserved: [],
          createdAt: new Date().toISOString(),
          reportedBy: { _id: 'owner-1', fullName: 'Citizen Owner' },
        },
      },
    });
    (reportsApi.getCommentsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: [],
    });

    const ownerUser = {
      id: 'owner-1',
      fullName: 'Citizen Owner',
      email: 'owner@example.com',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      trustScore: 24,
      reputationPoints: 40,
      role: 'citizen' as const,
    };

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrapWithAuth(
          ownerUser,
          <ReportDetailsScreen navigation={mockNav} route={mockRoute} />,
        ),
      );
    });

    const flatList = tree!.root.findByType(FlatList);
    let headerTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      headerTree = ReactTestRenderer.create(
        wrapWithAuth(ownerUser, flatList.props.ListHeaderComponent()),
      );
    });

    const rendered = JSON.stringify(headerTree!.toJSON());
    expect(rendered).toContain('Manage Your Report');
    expect(rendered).toContain('Edit Report');
    expect(rendered).toContain('Delete Report');
    expect(rendered).not.toContain('Moderator Tools');
    expect(rendered).not.toContain('Mark In Progress');
    expect(rendered).not.toContain('Mark Resolved');
    expect(rendered).not.toContain('Mark Rejected');

    // Owner triggers Edit Report modal and saves changes (never sending moderator status)
    (reportsApi.updateReportRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        report: {
          _id: 'rep-1',
          title: 'Broken street drain cover fixed title',
          description: 'Cover near market road collapsed.',
          category: 'drainage-blockage',
          status: 'pending',
          priority: 'medium',
          images: [],
          location: { type: 'Point', coordinates: [73.2355, 19.1668] },
          upvotes: [],
          personallyObserved: [],
          createdAt: new Date().toISOString(),
          reportedBy: { _id: 'owner-1', fullName: 'Citizen Owner' },
        },
      },
    });
    const editBtn = headerTree!.root.findByProps({ accessibilityLabel: 'Edit Report' });
    await act(async () => {
      editBtn.props.onPress();
    });
    const saveBtn = tree!.root.findByProps({ accessibilityLabel: 'Save Changes' });
    await act(async () => {
      await saveBtn.props.onPress();
    });
    expect(reportsApi.updateReportRequest).toHaveBeenCalledWith(
      'rep-1',
      expect.not.objectContaining({ status: expect.anything() }),
    );
    expect(reportsApi.updateReportStatusModeratorRequest).not.toHaveBeenCalled();

    // Owner confirms Delete Report
    (reportsApi.deleteReportRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
    });
    const deleteBtn = headerTree!.root.findByProps({ accessibilityLabel: 'Delete Report' });
    await act(async () => {
      deleteBtn.props.onPress();
    });
    const confirmDeleteButtons = tree!.root.findAllByProps({ accessibilityLabel: 'Delete Report' });
    await act(async () => {
      await confirmDeleteButtons[confirmDeleteButtons.length - 1]!.props.onPress();
    });
    expect(reportsApi.deleteReportRequest).toHaveBeenCalledWith('rep-1');
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('shows moderator status controls to moderators and alerts when status update fails', async () => {
    (reportsApi.getReportByIdRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        report: {
          _id: 'rep-1',
          title: 'Blocked culvert',
          description: 'Culvert blocked near railway crossing.',
          category: 'waterlogging',
          status: 'pending',
          priority: 'high',
          images: [],
          location: { type: 'Point', coordinates: [73.2355, 19.1668] },
          upvotes: [],
          personallyObserved: [],
          createdAt: new Date().toISOString(),
          reportedBy: { _id: 'owner-1', fullName: 'Citizen Owner' },
        },
      },
    });
    (reportsApi.getCommentsRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: [],
    });
    (reportsApi.updateReportStatusModeratorRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Moderator service timeout'),
    );

    const modUser = {
      id: 'mod-1',
      fullName: 'Moderator',
      email: 'mod@example.com',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      trustScore: 80,
      role: 'moderator' as const,
    };

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrapWithAuth(
          modUser,
          <ReportDetailsScreen navigation={mockNav} route={mockRoute} />,
        ),
      );
    });

    const flatList = tree!.root.findByType(FlatList);
    let headerTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      headerTree = ReactTestRenderer.create(
        wrapWithAuth(modUser, flatList.props.ListHeaderComponent()),
      );
    });

    const rendered = JSON.stringify(headerTree!.toJSON());
    expect(rendered).toContain('Moderator Tools');
    expect(rendered).toContain('Mark In Progress');
    expect(rendered).toContain('Mark Resolved');

    const resolveBtn = headerTree!.root.findByProps({ accessibilityLabel: 'Mark Resolved' });
    await act(async () => {
      await resolveBtn.props.onPress();
    });

    expect(Alert.alert).toHaveBeenCalledWith(
      'Status Update Failed',
      expect.any(String),
    );
  });

  it('never misrepresents failed alert API requests as No Active Environmental Alerts', async () => {
    (envApi.getAlertsRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Network offline'),
    );
    (envApi.getAlertHistoryRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Network offline'),
    );

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        wrapWithAuth(
          null,
          <EnvironmentalAlertsScreen
            navigation={mockNav}
            route={{ ...mockRoute, name: 'EnvironmentalAlerts' }}
          />,
        ),
      );
    });

    const rendered = JSON.stringify(tree!.toJSON());
    expect(rendered).toContain("Couldn't load alerts");
    expect(rendered).not.toContain('No Active Environmental Alerts');
  });

  it('renders ErrorState on ContributionHistoryScreen, LeaderboardScreen, and CitySelectorScreen API failures', async () => {
    (usersApi.getMyContributionsRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Server 500'),
    );
    let contribTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      contribTree = ReactTestRenderer.create(
        wrapWithAuth(
          null,
          <ContributionHistoryScreen
            navigation={mockNav}
            route={{ ...mockRoute, name: 'ContributionHistory' }}
          />,
        ),
      );
    });
    expect(JSON.stringify(contribTree!.toJSON())).toContain("Couldn't load contributions");
    expect(JSON.stringify(contribTree!.toJSON())).not.toContain('No contributions yet');

    (usersApi.getLeaderboardRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Server 500'),
    );
    let lbErrorTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      lbErrorTree = ReactTestRenderer.create(
        wrapWithAuth(
          null,
          <LeaderboardScreen
            navigation={mockNav}
            route={{ ...mockRoute, name: 'Leaderboard' }}
          />,
        ),
      );
    });
    expect(JSON.stringify(lbErrorTree!.toJSON())).toContain("Couldn't load leaderboard");
    expect(JSON.stringify(lbErrorTree!.toJSON())).not.toContain('No rankings yet');

    (envApi.listLocationsRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Server 500'),
    );
    let cityTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      cityTree = ReactTestRenderer.create(
        wrapWithAuth(
          null,
          <CitySelectorScreen
            navigation={mockNav}
            route={{ ...mockRoute, name: 'CitySelector' }}
          />,
        ),
      );
    });
    expect(JSON.stringify(cityTree!.toJSON())).toContain("Couldn't load cities");

    (groupsApi.getGroupDetailsRequest as jest.Mock).mockRejectedValueOnce(
      new Error('Group fetch failed'),
    );
    let groupErrTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      groupErrTree = ReactTestRenderer.create(
        wrapWithAuth(
          null,
          <GroupDetailsScreen
            navigation={mockNav}
            route={{ ...mockRoute, name: 'GroupDetails', params: { groupId: 'grp-1' } } as any}
          />,
        ),
      );
    });
    expect(JSON.stringify(groupErrTree!.toJSON())).toContain("Couldn't load group");
  });

  it('maintains consistent bounded Trust Score (0-100) and uncapped Reputation Points across Home, Profile, and Leaderboard', async () => {
    const highLegacyUser = {
      id: 'user-high',
      fullName: 'Aarav Patel',
      email: 'aarav@example.com',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      trustScore: 135,
      reputationPoints: 520,
      role: 'citizen' as const,
    };

    (envApi.getUnifiedOverviewRequest as jest.Mock).mockResolvedValueOnce({
      success: false,
      message: 'Offline',
    });

    let homeTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      homeTree = ReactTestRenderer.create(
        wrapWithAuth(
          highLegacyUser,
          <HomeScreen navigation={mockNav} route={{ ...mockRoute, name: 'Home' }} />,
        ),
      );
    });
    const homeJson = JSON.stringify(homeTree!.toJSON());
    expect(homeJson).toContain('100');
    expect(homeJson).not.toContain('135');

    let profileTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      profileTree = ReactTestRenderer.create(
        wrapWithAuth(
          highLegacyUser,
          <ProfileScreen navigation={mockNav} route={{ ...mockRoute, name: 'Profile' }} />,
        ),
      );
    });
    const profileJson = JSON.stringify(profileTree!.toJSON());
    expect(profileJson).toContain('Trust Score: 100/100');
    expect(profileJson).toContain('Reputation: 520 pts');

    (usersApi.getLeaderboardRequest as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        leaderboard: [
          {
            _id: 'user-high',
            rank: 1,
            fullName: 'Aarav Patel',
            trustScore: 135,
            reputationPoints: 520,
            resolvedReports: 12,
          },
        ],
      },
    });
    let lbTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      lbTree = ReactTestRenderer.create(
        wrapWithAuth(
          highLegacyUser,
          <LeaderboardScreen
            navigation={mockNav}
            route={{ ...mockRoute, name: 'Leaderboard' }}
          />,
        ),
      );
    });
    const lbFlatList = lbTree!.root.findByType(FlatList);
    let lbItemTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      lbItemTree = ReactTestRenderer.create(
        wrapWithAuth(
          highLegacyUser,
          lbFlatList.props.renderItem({ item: lbFlatList.props.data[0], index: 0 }),
        ),
      );
    });
    const extractText = (node: any): string => {
      if (node === null || node === undefined) return '';
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(extractText).join('');
      return extractText(node.children);
    };
    const lbText = extractText(lbItemTree!.toJSON());
    expect(lbText).toContain('City Champion');
    expect(lbText).toContain('520 Rep • Trust 100/100 • 12 Resolved');
  });
});

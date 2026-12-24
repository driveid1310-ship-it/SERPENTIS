import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Alert,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import Screen from '../components/Screen/Screen';
import ResultView from '../components/Result/ResultView';
import Header from '../components/Header/Header';
import AppCard from '../components/Card/AppCard';
import AppButton from '../components/Button/AppButton';
import IconButton from '../components/Button/IconButton';
import { ButtonGroup, StickyActionBar } from '../components/Button/ButtonGroup';
import ChoiceChip from '../components/Button/ChoiceChip';
import AppInput from '../components/Input/AppInput';
import AppIcon from '../components/Icon/AppIcon';
import BottomSheet from '../components/Sheet/BottomSheet';
import ConfirmDialog from '../components/Dialog/ConfirmDialog';
import SafeImage from '../components/Media/SafeImage';
import EmptyState from '../components/Feedback/EmptyState';
import ErrorState from '../components/Feedback/ErrorState';
import { SkeletonList } from '../components/Feedback/SkeletonLoader';
import { StatusBadge, type StatusTone } from '../components/Status/StatusIndicator';
import OfficialChannelsModal from '../components/FoodSafety/OfficialChannelsModal';
import { useTheme } from '../context/ThemeContext';
import type { ThemeTokens } from '../theme/themes';
import { useReportDetails } from '../hooks/useReportDetails';
import { useAuth } from '../hooks/useAuth';
import { getMyGroupsRequest, type Group } from '../api/groups';
import { initSocket } from '../services/socket';
import type { Comment } from '../types/comment';
import {
  REPORT_CATEGORY_OPTIONS,
  type ReportCategory,
  type ReportStatus,
} from '../types/report';

type ReportDetailsScreenProps = NativeStackScreenProps<
  RootStackParamList,
  'ReportDetails'
>;

const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  pending: 'Pending',
  'in-progress': 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
};

const REPORT_STATUS_TONE: Record<ReportStatus, StatusTone> = {
  pending: 'warning',
  'in-progress': 'info',
  resolved: 'success',
  rejected: 'danger',
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatRelativeTime(createdAt: string | undefined): string {
  if (!createdAt) return '';
  const createdTimestamp = new Date(createdAt).getTime();
  if (Number.isNaN(createdTimestamp)) return '';
  const elapsedMs = Date.now() - createdTimestamp;
  if (elapsedMs < MINUTE_MS) return 'Just now';
  if (elapsedMs < HOUR_MS) return `${Math.floor(elapsedMs / MINUTE_MS)}m ago`;
  if (elapsedMs < DAY_MS) return `${Math.floor(elapsedMs / HOUR_MS)}h ago`;
  return `${Math.floor(elapsedMs / DAY_MS)}d ago`;
}

interface ReportImageItemProps {
  uri: string;
  styles: ReturnType<typeof createStyles>;
}

function ReportImageItem({ uri, styles }: ReportImageItemProps) {
  if (!uri || typeof uri !== 'string' || uri.trim() === '') {
    return null;
  }

  return (
    <SafeImage
      uri={uri}
      containerStyle={styles.reportImageContainer}
      resizeMode="cover"
      showRetryOnError
      fallbackLabel="Image unavailable"
      accessibilityLabel="Report evidence photo"
    />
  );
}

export default function ReportDetailsScreen({
  route,
  navigation,
}: ReportDetailsScreenProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { reportId } = route.params;
  const { user } = useAuth();
  const {
    report,
    comments,
    status,
    errorMessage,
    isPostingComment,
    commentError,
    deletingCommentId,
    isUpdatingReport,
    actionError,
    isUpvoted,
    isObserved,
    retry,
    submitComment,
    removeComment,
    toggleUpvote,
    toggleObservation,
    changeStatus,
    editReport,
    removeReport,
  } = useReportDetails(reportId);

  const [commentText, setCommentText] = useState('');
  const [shareModalVisible, setShareModalVisible] = useState(false);
  const [officialModalVisible, setOfficialModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [deleteDialogVisible, setDeleteDialogVisible] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState<Comment | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<ReportCategory>('other');
  const [editValidationError, setEditValidationError] = useState<string | null>(null);
  const [sharedGroup, setSharedGroup] = useState<Group | null>(null);
  const [myGroups, setMyGroups] = useState<Group[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [sharing, setSharing] = useState(false);

  const openEditModal = useCallback(() => {
    if (!report) return;
    setEditTitle(report.title);
    setEditDescription(report.description);
    setEditCategory(report.category);
    setEditValidationError(null);
    setEditModalVisible(true);
  }, [report]);

  const handleSaveEdit = useCallback(async () => {
    const trimmedTitle = editTitle.trim();
    const trimmedDesc = editDescription.trim();
    if (trimmedTitle.length < 3) {
      setEditValidationError('Title must be at least 3 characters long.');
      return;
    }
    if (trimmedDesc.length < 10) {
      setEditValidationError('Description must be at least 10 characters long.');
      return;
    }
    setEditValidationError(null);
    const result = await editReport({
      title: trimmedTitle,
      description: trimmedDesc,
      category: editCategory,
    });
    if (result.ok) {
      setEditModalVisible(false);
    } else if (result.error) {
      setEditValidationError(result.error);
    }
  }, [editCategory, editDescription, editReport, editTitle]);

  const handleConfirmDelete = useCallback(async () => {
    const result = await removeReport();
    if (result.ok) {
      setDeleteDialogVisible(false);
      navigation.goBack();
    } else {
      setDeleteDialogVisible(false);
      Alert.alert('Unable to Delete', result.error ?? 'Failed to delete report.');
    }
  }, [navigation, removeReport]);

  const handleModStatusChange = useCallback(
    async (nextStatus: ReportStatus) => {
      const result = await changeStatus(nextStatus);
      if (!result.ok && result.error) {
        Alert.alert('Status Update Failed', result.error);
      }
    },
    [changeStatus],
  );

  const handleOfficialFilingUpdated = useCallback(() => {
    retry();
  }, [retry]);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const openShareModal = useCallback(async () => {
    setShareModalVisible(true);
    setLoadingGroups(true);
    try {
      const groups = await getMyGroupsRequest();
      setMyGroups(groups);
    } catch {
      setMyGroups([]);
    } finally {
      setLoadingGroups(false);
    }
  }, []);

  const shareToGroup = useCallback(
    async (group: Group) => {
      if (!report || sharing) return;
      setSharing(true);
      try {
        const socket = await initSocket();
        if (!socket) {
          Alert.alert('Error', 'Could not connect to chat.');
          return;
        }
        socket.emit('joinGroup', group._id);
        socket.emit(
          'sendMessage',
          { groupId: group._id, text: `Shared: ${report.title}`, sharedReport: report._id },
          (res: { success?: boolean }) => {
            if (res?.success) {
              setShareModalVisible(false);
              setSharedGroup(group);
            } else {
              Alert.alert('Error', 'Failed to share report.');
            }
          },
        );
      } catch {
        Alert.alert('Error', 'Failed to share report.');
      } finally {
        setSharing(false);
      }
    },
    [report, sharing],
  );

  const handlePostComment = useCallback(async () => {
    if (!commentText.trim()) return;
    const success = await submitComment(commentText);
    if (success) {
      setCommentText('');
    }
  }, [commentText, submitComment]);

  const handleConfirmDeleteComment = useCallback(async () => {
    if (!commentToDelete) return;
    const result = await removeComment(commentToDelete._id);
    setCommentToDelete(null);
    if (!result.ok && result.error) {
      Alert.alert('Unable to Delete Comment', result.error);
    }
  }, [commentToDelete, removeComment]);

  const renderComment = useCallback(
    ({ item }: { item: Comment }) => {
      const commentOwnerId =
        typeof item.user === 'object' && item.user !== null ? item.user._id : null;
      const canDeleteComment = Boolean(
        user &&
          ((commentOwnerId && commentOwnerId === user.id) ||
            user.role === 'moderator' ||
            user.role === 'admin'),
      );

      return (
        <AppCard style={styles.commentItem}>
          <View style={styles.commentHeader}>
            <Text style={styles.commentAuthor}>
              {item.user?.fullName ??
                (item.user?.email ? item.user.email.split('@')[0] : 'Citizen')}
            </Text>
            <View style={styles.commentHeaderRight}>
              <Text style={styles.commentTime}>
                {formatRelativeTime(item.createdAt)}
              </Text>
              {canDeleteComment ? (
                <IconButton
                  icon="trash-2"
                  size="sm"
                  variant="ghost"
                  accessibilityLabel="Delete comment"
                  disabled={deletingCommentId === item._id}
                  onPress={() => setCommentToDelete(item)}
                />
              ) : null}
            </View>
          </View>
          <Text style={styles.commentContent}>{item.content}</Text>
        </AppCard>
      );
    },
    [deletingCommentId, styles, user],
  );

  const renderHeader = useCallback(() => {
    if (!report) return null;

    return (
      <View style={styles.detailsContainer}>
        <AppCard elevation="sm" style={styles.reportCard}>
          <Text style={styles.reportTitle}>{report.title}</Text>

          <View style={styles.badgeRow}>
            <StatusBadge label={report.category} tone="primary" />
            <StatusBadge
              label={REPORT_STATUS_LABELS[report.status] || report.status}
              tone={REPORT_STATUS_TONE[report.status] || 'neutral'}
            />
            {report.verified ? (
              <StatusBadge
                label="Verified"
                tone="success"
                icon="shield-check"
              />
            ) : null}
            {report.isDuplicate ? (
              <StatusBadge label="Duplicate" tone="danger" />
            ) : null}
          </View>

          <Text style={styles.metaText}>
            Reported {formatRelativeTime(report.createdAt)} • Priority:{' '}
            <Text style={styles.priorityText}>{report.priority}</Text>
          </Text>

          <Text style={styles.description}>{report.description}</Text>

          {report.images && report.images.length > 0 ? (
            <View style={styles.imageGallery}>
              {report.images
                .filter((img) => typeof img === 'string' && img.trim().length > 0)
                .map((img, index) => (
                  <ReportImageItem
                    key={`${img}-${index}`}
                    uri={img}
                    styles={styles}
                  />
                ))}
            </View>
          ) : null}

          {(report.category === 'food-safety' || report.foodSafetyDetails) && (
            <View style={styles.foodSafetyBox}>
              <View style={styles.foodSafetyHeaderRow}>
                <View style={styles.foodTitleWrap}>
                  <AppIcon name="utensils" size="sm" color={theme.colors.info} />
                  <Text style={styles.foodSafetyHeaderTitle}>
                    Food Safety Details
                  </Text>
                </View>
                <StatusBadge
                  label={
                    report.foodSafetyDetails?.officialFiling?.status ===
                    'filed_by_citizen'
                      ? 'Authority Docket Logged'
                      : 'Statutory Filing Needed'
                  }
                  tone={
                    report.foodSafetyDetails?.officialFiling?.status ===
                    'filed_by_citizen'
                      ? 'success'
                      : 'warning'
                  }
                />
              </View>

              {report.foodSafetyDetails?.establishmentName ? (
                <View style={styles.foodFieldRow}>
                  <Text style={styles.foodFieldLabel}>Establishment</Text>
                  <Text style={styles.foodFieldValue}>
                    {report.foodSafetyDetails.establishmentName}
                  </Text>
                </View>
              ) : null}

              {report.foodSafetyDetails?.foodItem ? (
                <View style={styles.foodFieldRow}>
                  <Text style={styles.foodFieldLabel}>Product / Item</Text>
                  <Text style={styles.foodFieldValue}>
                    {report.foodSafetyDetails.foodItem}
                  </Text>
                </View>
              ) : null}

              {report.foodSafetyDetails?.concernType ? (
                <View style={styles.foodFieldRow}>
                  <Text style={styles.foodFieldLabel}>Concern</Text>
                  <Text style={styles.foodFieldValue}>
                    {report.foodSafetyDetails.concernType.toUpperCase()}
                  </Text>
                </View>
              ) : null}

              {report.foodSafetyDetails?.officialFiling?.docketNumber ? (
                <View style={styles.docketDisplayRow}>
                  <Text style={styles.docketLabel}>
                    Official Docket (
                    {report.foodSafetyDetails.officialFiling.channelName || 'Regulator'}):
                  </Text>
                  <Text style={styles.docketValue}>
                    {report.foodSafetyDetails.officialFiling.docketNumber}
                  </Text>
                </View>
              ) : null}

              <View style={styles.disclaimerInline}>
                <Text style={styles.disclaimerInlineText}>
                  SERPENTIS is a civic awareness platform, not a government regulator. Official enforcement requires lodging a grievance with statutory authorities.
                </Text>
              </View>

              <AppButton
                label="Official Filing Guide & Dossier"
                onPress={() => setOfficialModalVisible(true)}
                size="md"
                rightIcon={<AppIcon name="external-link" size="xs" color={theme.colors.onPrimary} />}
              />
            </View>
          )}

          {user && (user.role === 'moderator' || user.role === 'admin') ? (
            <View style={styles.moderatorBlock}>
              <Text style={styles.moderatorTitle}>Moderator Tools</Text>
              {actionError ? (
                <Text style={styles.actionErrorText}>{actionError}</Text>
              ) : null}
              <ButtonGroup style={styles.modButtons}>
                {report.status !== 'in-progress' ? (
                  <AppButton
                    label="Mark In Progress"
                    onPress={() => handleModStatusChange('in-progress')}
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    disabled={isUpdatingReport}
                    loading={isUpdatingReport}
                    style={styles.modBtn}
                  />
                ) : null}
                {report.status !== 'resolved' ? (
                  <AppButton
                    label="Mark Resolved"
                    onPress={() => handleModStatusChange('resolved')}
                    size="sm"
                    fullWidth={false}
                    disabled={isUpdatingReport}
                    loading={isUpdatingReport}
                    style={styles.modBtn}
                  />
                ) : null}
                {report.status !== 'rejected' ? (
                  <AppButton
                    label="Mark Rejected"
                    onPress={() => handleModStatusChange('rejected')}
                    variant="destructive"
                    size="sm"
                    fullWidth={false}
                    disabled={isUpdatingReport}
                    loading={isUpdatingReport}
                    style={styles.modBtn}
                  />
                ) : null}
              </ButtonGroup>
            </View>
          ) : null}

          {user && user.id === report.reportedBy?._id ? (
            <View style={styles.moderatorBlock}>
              <Text style={styles.moderatorTitle}>Manage Your Report</Text>
              {actionError &&
              user.role !== 'moderator' &&
              user.role !== 'admin' ? (
                <Text style={styles.actionErrorText}>{actionError}</Text>
              ) : null}
              <ButtonGroup style={styles.modButtons}>
                <AppButton
                  label="Edit Report"
                  onPress={openEditModal}
                  variant="outline"
                  size="sm"
                  fullWidth={false}
                  disabled={isUpdatingReport}
                  leftIcon={<AppIcon name="file-text" size="xs" color={theme.colors.primary} />}
                  style={styles.modBtn}
                />
                <AppButton
                  label="Delete Report"
                  onPress={() => setDeleteDialogVisible(true)}
                  variant="destructive"
                  size="sm"
                  fullWidth={false}
                  disabled={isUpdatingReport}
                  leftIcon={<AppIcon name="trash-2" size="xs" color={theme.colors.error} />}
                  style={styles.modBtn}
                />
              </ButtonGroup>
            </View>
          ) : null}

          <ButtonGroup style={styles.actionRow}>
            <ChoiceChip
              label={`Support (${report.upvotes?.length || 0})`}
              leftIcon="thumbs-up"
              selected={isUpvoted}
              onPress={toggleUpvote}
              size="sm"
              style={styles.engagementChip}
            />
            <ChoiceChip
              label={`Observed (${(report.personallyObserved && report.personallyObserved.length) || 0})`}
              leftIcon="eye"
              selected={isObserved}
              onPress={toggleObservation}
              size="sm"
              style={styles.engagementChip}
            />
          </ButtonGroup>

          <AppButton
            label="Discuss in Community"
            onPress={openShareModal}
            variant="secondary"
            size="md"
            leftIcon={<AppIcon name="share-2" size="xs" color={theme.colors.text} />}
            style={styles.shareButton}
          />
        </AppCard>

        <Text style={styles.sectionTitle}>Community Comments</Text>
      </View>
    );
  }, [
    report,
    isUpvoted,
    toggleUpvote,
    isObserved,
    toggleObservation,
    user,
    actionError,
    isUpdatingReport,
    handleModStatusChange,
    openEditModal,
    openShareModal,
    styles,
    theme,
  ]);

  const renderEmptyComments = useCallback(
    () => (
      <EmptyState
        icon="message-square"
        title="No comments yet"
        description="Share an update or observation from this location."
      />
    ),
    [],
  );

  if (sharedGroup) {
    return (
      <ResultView
        status="success"
        title="Report Shared"
        description="The report has been shared with your selected community group."
        primaryAction={{
          label: 'Open Group',
          onPress: () => {
            const gid = sharedGroup._id;
            setSharedGroup(null);
            navigation.navigate('GroupDetails', { groupId: gid });
          },
        }}
        secondaryAction={{
          label: 'Done',
          onPress: () => setSharedGroup(null),
        }}
      />
    );
  }

  if (status === 'loading' && !report) {
    return (
      <Screen scrollable={false}>
        <Header title="Report Details" onBackPress={handleBackPress} />
        <View style={styles.loadingWrap}>
          <SkeletonList count={2} />
        </View>
      </Screen>
    );
  }

  if (status === 'error' && !report) {
    return (
      <Screen scrollable={false}>
        <Header title="Report Details" onBackPress={handleBackPress} />
        <View style={styles.centerContainer}>
          <ErrorState
            message={errorMessage ?? 'Failed to load report.'}
            onRetry={retry}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scrollable={false}>
      <Header title="Report Details" onBackPress={handleBackPress} />

      <FlatList
        data={comments}
        keyExtractor={(item) => item._id}
        renderItem={renderComment}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmptyComments}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <StickyActionBar style={styles.composerContainer}>
        {commentError ? (
          <Text style={styles.composerError}>{commentError}</Text>
        ) : null}
        <View style={styles.composerInputRow}>
          <AppInput
            placeholder="Add a comment..."
            value={commentText}
            onChangeText={setCommentText}
            containerStyle={styles.composerInput}
            multiline
            maxLength={500}
            editable={!isPostingComment}
          />
          <AppButton
            label="Post"
            onPress={handlePostComment}
            variant="primary"
            size="md"
            fullWidth={false}
            style={styles.composerButton}
            disabled={!commentText.trim() || isPostingComment}
            loading={isPostingComment}
          />
        </View>
      </StickyActionBar>

      <BottomSheet
        visible={shareModalVisible}
        onClose={() => setShareModalVisible(false)}
        title="Share to Community Group"
        subtitle="Select one of your joined groups"
      >
        {loadingGroups ? (
          <ActivityIndicator size="small" color={theme.colors.primary} style={styles.sheetLoader} />
        ) : myGroups.length === 0 ? (
          <EmptyState
            icon="users"
            title="No groups joined yet"
            description="Join a community group first to share reports into its discussion."
          />
        ) : (
          <View style={styles.sheetList}>
            {myGroups.map((g) => (
              <AppCard
                key={g._id}
                onPress={() => shareToGroup(g)}
                style={styles.modalGroupItem}
              >
                <View style={styles.modalGroupRow}>
                  <View style={styles.modalGroupText}>
                    <Text style={styles.modalGroupName}>{g.name}</Text>
                    <Text style={styles.modalGroupMeta}>{g.memberCount} members</Text>
                  </View>
                  <AppIcon name="send" size="sm" color={theme.colors.primary} />
                </View>
              </AppCard>
            ))}
          </View>
        )}
      </BottomSheet>

      {report ? (
        <OfficialChannelsModal
          visible={officialModalVisible}
          onClose={() => setOfficialModalVisible(false)}
          report={report}
          onFilingUpdated={handleOfficialFilingUpdated}
          theme={theme}
        />
      ) : null}

      <BottomSheet
        visible={editModalVisible}
        onClose={() => setEditModalVisible(false)}
        title="Edit Report"
        subtitle="Update your civic report details"
      >
        <AppInput
          label="Title"
          value={editTitle}
          onChangeText={setEditTitle}
          placeholder="Concise issue summary"
          maxLength={120}
        />
        <AppInput
          label="Description"
          value={editDescription}
          onChangeText={setEditDescription}
          placeholder="Describe what you observed"
          multiline
          maxLength={1000}
        />
        <Text style={styles.editCategoryLabel}>Category</Text>
        <View style={styles.editCategoryWrap}>
          {REPORT_CATEGORY_OPTIONS.map((opt) => (
            <ChoiceChip
              key={opt.key}
              label={opt.label}
              selected={editCategory === opt.key}
              onPress={() => setEditCategory(opt.key)}
              size="sm"
            />
          ))}
        </View>
        {editValidationError ? (
          <Text style={styles.actionErrorText}>{editValidationError}</Text>
        ) : null}
        <ButtonGroup>
          <AppButton
            label="Cancel"
            variant="secondary"
            size="md"
            fullWidth={false}
            onPress={() => setEditModalVisible(false)}
            disabled={isUpdatingReport}
            style={styles.modBtn}
          />
          <AppButton
            label="Save Changes"
            size="md"
            fullWidth={false}
            onPress={handleSaveEdit}
            loading={isUpdatingReport}
            disabled={isUpdatingReport}
            style={styles.modBtn}
          />
        </ButtonGroup>
      </BottomSheet>

      <ConfirmDialog
        visible={deleteDialogVisible}
        title="Delete Report?"
        message="This will permanently remove your report and its comments. This action cannot be undone."
        icon="trash-2"
        confirmLabel="Delete Report"
        destructive
        loading={isUpdatingReport}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteDialogVisible(false)}
      />

      <ConfirmDialog
        visible={Boolean(commentToDelete)}
        title="Delete Comment?"
        message="Remove this comment from the discussion?"
        icon="trash-2"
        confirmLabel="Delete Comment"
        destructive
        loading={Boolean(commentToDelete && deletingCommentId === commentToDelete._id)}
        onConfirm={handleConfirmDeleteComment}
        onCancel={() => setCommentToDelete(null)}
      />
    </Screen>
  );
}

const createStyles = (theme: ThemeTokens) =>
  StyleSheet.create({
    listContent: {
      paddingHorizontal: theme.spacing.md,
      paddingBottom: theme.spacing.xl,
    },
    loadingWrap: {
      padding: theme.spacing.md,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.md,
    },
    detailsContainer: {
      paddingTop: theme.spacing.md,
    },
    reportCard: {
      marginBottom: theme.spacing.lg,
      padding: theme.spacing.md,
    },
    reportTitle: {
      fontSize: theme.typography.fontSizes.xl,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: theme.spacing.sm,
    },
    badgeRow: {
      flexDirection: 'row',
      gap: theme.spacing.xs,
      flexWrap: 'wrap',
      marginBottom: theme.spacing.sm,
    },
    metaText: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
      marginBottom: theme.spacing.md,
    },
    priorityText: {
      fontWeight: theme.typography.fontWeights.bold,
      textTransform: 'capitalize',
      color: theme.colors.textSecondary,
    },
    description: {
      fontSize: theme.typography.fontSizes.md,
      color: theme.colors.textSecondary,
      lineHeight: 22,
      marginBottom: theme.spacing.md,
    },
    imageGallery: {
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    reportImageContainer: {
      width: '100%',
      height: 200,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceMuted,
      overflow: 'hidden',
      justifyContent: 'center',
      alignItems: 'center',
    },
    moderatorBlock: {
      paddingTop: theme.spacing.md,
      marginBottom: theme.spacing.md,
      borderTopWidth: 1,
      borderColor: theme.colors.border,
    },
    moderatorTitle: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.sm,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    modButtons: {
      flexWrap: 'wrap',
    },
    modBtn: {
      flex: 1,
    },
    actionErrorText: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.sm,
    },
    editCategoryLabel: {
      fontSize: theme.typography.fontSizes.xs,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.xs,
    },
    editCategoryWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: theme.spacing.md,
    },
    actionRow: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      paddingTop: theme.spacing.md,
      flexWrap: 'wrap',
    },
    engagementChip: {
      flex: 1,
    },
    shareButton: {
      marginTop: theme.spacing.md,
    },
    sectionTitle: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginBottom: theme.spacing.sm,
    },
    commentItem: {
      marginBottom: theme.spacing.sm,
      padding: theme.spacing.md,
    },
    commentHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    commentHeaderRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    commentAuthor: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    commentTime: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textTertiary,
    },
    commentContent: {
      fontSize: theme.typography.fontSizes.sm,
      color: theme.colors.textSecondary,
      lineHeight: 20,
    },
    composerContainer: {
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    composerError: {
      color: theme.colors.error,
      fontSize: theme.typography.fontSizes.xs,
      marginBottom: theme.spacing.xs,
    },
    composerInputRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: theme.spacing.sm,
    },
    composerInput: {
      flex: 1,
      marginBottom: 0,
    },
    composerButton: {
      height: 48,
    },
    sheetLoader: {
      marginVertical: theme.spacing.lg,
    },
    sheetList: {
      gap: theme.spacing.sm,
    },
    modalGroupItem: {
      padding: theme.spacing.md,
    },
    modalGroupRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalGroupText: {
      flex: 1,
    },
    modalGroupName: {
      fontSize: theme.typography.fontSizes.md,
      fontWeight: theme.typography.fontWeights.semibold,
      color: theme.colors.text,
    },
    modalGroupMeta: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    foodSafetyBox: {
      backgroundColor: theme.colors.surfaceMuted,
      borderWidth: 1,
      borderColor: theme.colors.info + '55',
      borderRadius: theme.radius.md,
      padding: theme.spacing.md,
      marginBottom: theme.spacing.md,
    },
    foodSafetyHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.sm,
      flexWrap: 'wrap',
      gap: 6,
    },
    foodTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    foodSafetyHeaderTitle: {
      fontSize: theme.typography.fontSizes.sm,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
    },
    foodFieldRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 3,
    },
    foodFieldLabel: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.textSecondary,
    },
    foodFieldValue: {
      fontSize: theme.typography.fontSizes.xs,
      color: theme.colors.text,
      fontWeight: theme.typography.fontWeights.semibold,
      flex: 1,
      textAlign: 'right',
    },
    docketDisplayRow: {
      backgroundColor: theme.colors.infoSoft,
      borderRadius: theme.radius.sm,
      padding: theme.spacing.sm,
      marginTop: theme.spacing.xs,
    },
    docketLabel: {
      fontSize: 11,
      color: theme.colors.info,
      fontWeight: theme.typography.fontWeights.semibold,
    },
    docketValue: {
      fontSize: 13,
      fontWeight: theme.typography.fontWeights.bold,
      color: theme.colors.text,
      marginTop: 2,
    },
    disclaimerInline: {
      backgroundColor: theme.colors.warningSoft,
      borderRadius: theme.radius.sm,
      padding: theme.spacing.sm,
      marginVertical: theme.spacing.sm,
    },
    disclaimerInlineText: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      lineHeight: 16,
    },
  });

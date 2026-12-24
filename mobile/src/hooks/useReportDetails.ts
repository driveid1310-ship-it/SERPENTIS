import { useState, useCallback, useEffect } from 'react';
import { Alert } from 'react-native';
import type { Report, ReportCategory, ReportStatus } from '../types/report';
import type { Comment } from '../types/comment';
import {
  fetchReportById,
  fetchComments,
  postComment,
  deleteReportComment,
  addUpvote,
  removeUpvote,
  toggleObservation as toggleObservationService,
  updateReportStatusMod,
  updateReportCreator,
  deleteReport as deleteReportService,
} from '../services/reportService';
import { useAuth } from './useAuth';

export function useReportDetails(reportId: string) {
  const { user, refreshUser } = useAuth();
  const [report, setReport] = useState<Report | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isPostingComment, setIsPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [isUpdatingReport, setIsUpdatingReport] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  const isUpvoted =
    user && report ? report.upvotes.includes(user.id) : false;

  const loadData = useCallback(async () => {
    setStatus('loading');
    setErrorMessage(null);
    try {
      const [fetchedReport, fetchedComments] = await Promise.all([
        fetchReportById(reportId),
        fetchComments(reportId),
      ]);
      setReport(fetchedReport);
      setComments(fetchedComments);
      setStatus('success');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load report.',
      );
      setStatus('error');
    }
  }, [reportId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const submitComment = useCallback(
    async (content: string) => {
      setCommentError(null);
      setIsPostingComment(true);
      try {
        const newComment = await postComment(reportId, content);
        setComments((prev) => [newComment, ...prev]);
        return true;
      } catch (error) {
        setCommentError(
          error instanceof Error ? error.message : 'Unable to post comment.',
        );
        return false;
      } finally {
        setIsPostingComment(false);
      }
    },
    [reportId],
  );

  const isObserved = Boolean(user && report?.personallyObserved?.includes(user.id));

  const toggleObservation = useCallback(async () => {
    if (!user || !report) return;

    const previousObs = report.personallyObserved || [];
    const newObs = isObserved
      ? previousObs.filter((id) => id !== user.id)
      : [...previousObs, user.id];

    setReport({ ...report, personallyObserved: newObs });

    try {
      await toggleObservationService(report._id);
    } catch {
      // Revert on failure
      setReport({ ...report, personallyObserved: previousObs });
      Alert.alert('Error', 'Failed to update observation.');
    }
  }, [user, report, isObserved]);

  const toggleUpvote = useCallback(async () => {
    if (!user || !report) return;

    const previousUpvotes = [...report.upvotes];
    const newUpvotes = isUpvoted
      ? previousUpvotes.filter((id) => id !== user.id)
      : [...previousUpvotes, user.id];

    setReport({ ...report, upvotes: newUpvotes });

    try {
      if (isUpvoted) {
        await removeUpvote(report._id);
      } else {
        await addUpvote(report._id);
      }
    } catch {
      // Revert on failure
      setReport({ ...report, upvotes: previousUpvotes });
    }
  }, [user, report, isUpvoted]);

  const changeStatus = useCallback(
    async (newStatus: ReportStatus): Promise<{ ok: boolean; error?: string }> => {
      if (!report) {
        return { ok: false, error: 'Report details are unavailable.' };
      }
      const isStaff = user?.role === 'moderator' || user?.role === 'admin';
      if (!isStaff) {
        const msg = 'Only moderators or administrators can update report status.';
        setActionError(msg);
        return { ok: false, error: msg };
      }

      setActionError(null);
      setIsUpdatingReport(true);
      try {
        const updated = await updateReportStatusMod(report._id, newStatus);
        setReport(updated);
        refreshUser().catch(() => {});
        return { ok: true };
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Unable to update report status. Please try again.';
        setActionError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsUpdatingReport(false);
      }
    },
    [report, user?.role, refreshUser],
  );

  const editReport = useCallback(
    async (payload: {
      title: string;
      description: string;
      category: ReportCategory;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!report) {
        return { ok: false, error: 'Report details are unavailable.' };
      }
      setActionError(null);
      setIsUpdatingReport(true);
      try {
        const updated = await updateReportCreator(report._id, payload);
        setReport(updated);
        return { ok: true };
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Unable to save report edits.';
        setActionError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsUpdatingReport(false);
      }
    },
    [report],
  );

  const removeReport = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!report) {
      return { ok: false, error: 'Report details are unavailable.' };
    }
    setActionError(null);
    setIsUpdatingReport(true);
    try {
      await deleteReportService(report._id);
      refreshUser().catch(() => {});
      return { ok: true };
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to delete report.';
      setActionError(msg);
      return { ok: false, error: msg };
    } finally {
      setIsUpdatingReport(false);
    }
  }, [report, refreshUser]);

  const removeComment = useCallback(
    async (commentId: string): Promise<{ ok: boolean; error?: string }> => {
      setCommentError(null);
      setDeletingCommentId(commentId);
      try {
        await deleteReportComment(commentId);
        setComments((prev) => prev.filter((c) => c._id !== commentId));
        return { ok: true };
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : 'Unable to delete comment.';
        setCommentError(msg);
        return { ok: false, error: msg };
      } finally {
        setDeletingCommentId(null);
      }
    },
    [],
  );

  return {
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
    retry: loadData,
    submitComment,
    removeComment,
    toggleUpvote,
    toggleObservation,
    changeStatus,
    editReport,
    removeReport,
  };
}

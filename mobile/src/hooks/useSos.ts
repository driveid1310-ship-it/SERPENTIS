import { useCallback, useEffect, useState } from 'react';
import {
  fetchActiveSosAlerts,
  resolveSosAlert,
  SosServiceError,
} from '../services/sosService';
import type { SOSAlert } from '../types/sos';

export type SosAlertsStatus = 'loading' | 'success' | 'empty' | 'error';

interface UseSosResult {
  status: SosAlertsStatus;
  alerts: SOSAlert[];
  errorMessage: string | null;
  actionError: string | null;
  resolvingId: string | null;
  refetch: () => void;
  resolveAlert: (id: string) => Promise<boolean>;
}

export function useSos(): UseSosResult {
  const [status, setStatus] = useState<SosAlertsStatus>('loading');
  const [alerts, setAlerts] = useState<SOSAlert[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [refetchIndex, setRefetchIndex] = useState(0);

  useEffect(() => {
    let isActive = true;

    setStatus('loading');
    setErrorMessage(null);

    fetchActiveSosAlerts()
      .then((result) => {
        if (!isActive) {
          return;
        }
        setAlerts(result);
        setStatus(result.length === 0 ? 'empty' : 'success');
      })
      .catch((error: unknown) => {
        if (!isActive) {
          return;
        }
        setAlerts([]);
        setStatus('error');
        setErrorMessage(
          error instanceof SosServiceError
            ? error.message
            : 'Something went wrong while loading active SOS alerts.',
        );
      });

    return () => {
      isActive = false;
    };
  }, [refetchIndex]);

  const refetch = useCallback(() => {
    setRefetchIndex((previous) => previous + 1);
  }, []);

  const resolveAlert = useCallback(async (id: string): Promise<boolean> => {
    setActionError(null);
    setResolvingId(id);
    try {
      await resolveSosAlert(id);
      setAlerts((previous) => {
        const next = previous.filter((alert) => alert._id !== id);
        if (next.length === 0) {
          setStatus('empty');
        }
        return next;
      });
      return true;
    } catch (error: unknown) {
      setActionError(
        error instanceof SosServiceError
          ? error.message
          : 'Unable to resolve this SOS alert.',
      );
      return false;
    } finally {
      setResolvingId(null);
    }
  }, []);

  return {
    status,
    alerts,
    errorMessage,
    actionError,
    resolvingId,
    refetch,
    resolveAlert,
  };
}

export default useSos;

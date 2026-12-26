import mongoose from 'mongoose';
import { sanitizeErrorMessage } from '../middleware/errorMiddleware.js';

export interface DatabaseHealthSummary {
  state: string;
  reconnectCount: number;
  lastConnectedAt: string | null;
  lastDisconnectedAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
}

export interface DatabaseConnectOptions {
  uri?: string | undefined;
  maxAttempts?: number | undefined;
  baseDelayMs?: number | undefined;
  exitOnFailure?: boolean | undefined;
  connectFn?: ((uri: string, opts: mongoose.ConnectOptions) => Promise<unknown>) | undefined;
}

const DB_STATES: readonly string[] = ['disconnected', 'connected', 'connecting', 'disconnecting'];

let listenersBound = false;
let hasConnectedOnce = false;
let reconnectCount = 0;
let lastConnectedAt: string | null = null;
let lastDisconnectedAt: string | null = null;
let lastErrorAt: string | null = null;
let lastErrorMessage: string | null = null;

function ensureConnectionListeners(): void {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('connected', () => {
    const nowIso = new Date().toISOString();
    if (hasConnectedOnce) {
      reconnectCount += 1;
    }
    hasConnectedOnce = true;
    lastConnectedAt = nowIso;
    lastErrorMessage = null;
    console.info('[SERPENTIS DB] MongoDB connected');
  });

  mongoose.connection.on('reconnected', () => {
    reconnectCount += 1;
    lastConnectedAt = new Date().toISOString();
    lastErrorMessage = null;
    console.info(`[SERPENTIS DB] MongoDB reconnected (count=${reconnectCount})`);
  });

  mongoose.connection.on('disconnected', () => {
    lastDisconnectedAt = new Date().toISOString();
    console.warn('[SERPENTIS DB] MongoDB disconnected');
  });

  mongoose.connection.on('error', (err) => {
    lastErrorAt = new Date().toISOString();
    lastErrorMessage = sanitizeErrorMessage(err);
    console.error(`[SERPENTIS DB] Connection error: ${lastErrorMessage}`);
  });
}

export function getDatabaseHealthSummary(): DatabaseHealthSummary {
  const readyState = mongoose.connection.readyState;
  return {
    state: DB_STATES[readyState] ?? 'unknown',
    reconnectCount,
    lastConnectedAt,
    lastDisconnectedAt,
    lastErrorAt,
    lastErrorMessage,
  };
}

export function resetDatabaseHealthForTests(): void {
  hasConnectedOnce = false;
  reconnectCount = 0;
  lastConnectedAt = null;
  lastDisconnectedAt = null;
  lastErrorAt = null;
  lastErrorMessage = null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const connectDB = async (options?: DatabaseConnectOptions): Promise<boolean> => {
  ensureConnectionListeners();

  const uri = options?.uri ?? (process.env.MONGO_URI as string);
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 4);
  const baseDelayMs = Math.max(1, options?.baseDelayMs ?? 1500);
  const exitOnFailure = options?.exitOnFailure ?? true;
  const connectImpl =
    options?.connectFn ??
    ((targetUri: string, connectOpts: mongoose.ConnectOptions) =>
      mongoose.connect(targetUri, connectOpts));

  const mongooseOptions: mongoose.ConnectOptions = {
    serverSelectionTimeoutMS: 8000,
    socketTimeoutMS: 45000,
    maxPoolSize: 20,
    minPoolSize: 2,
  };

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await connectImpl(uri, mongooseOptions);
      lastConnectedAt = new Date().toISOString();
      lastErrorMessage = null;
      if (attempt > 1) {
        reconnectCount += 1;
      }
      hasConnectedOnce = true;
      return true;
    } catch (error) {
      lastError = error;
      lastErrorAt = new Date().toISOString();
      lastErrorMessage = sanitizeErrorMessage(error);
      console.error(
        `[SERPENTIS DB] Connection attempt ${attempt}/${maxAttempts} failed: ${lastErrorMessage}`,
      );
      if (attempt < maxAttempts) {
        const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
        await sleep(delayMs);
      }
    }
  }

  console.error('[SERPENTIS DB] Exhausted MongoDB connection retries.');
  if (exitOnFailure) {
    process.exit(1);
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('MongoDB connection failed after retries.');
};

export default connectDB;

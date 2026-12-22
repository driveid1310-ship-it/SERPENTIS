import nodemailer, { type SendMailOptions } from 'nodemailer';
import { isPasswordResetSecretConfigured } from '../config/envValidation.js';

const DEFAULT_SMTP_TIMEOUT_MS = 10_000;
const SAFE_SMTP_ERROR_CODE_REGEX = /^[A-Z0-9_]{2,24}$/;

interface SmtpConfiguration {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
}

export interface SmtpTransportOptions {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
}

export interface SmtpTransportLike {
  verify(): Promise<unknown>;
  sendMail(mailOptions: SendMailOptions): Promise<unknown>;
  close?: () => void;
}

export type EmailTransportFactory = (
  options: SmtpTransportOptions,
) => SmtpTransportLike;

export type SmtpVerificationStatus =
  | 'verified'
  | 'unconfigured'
  | 'auth_failed'
  | 'timeout'
  | 'connection_failed';

export interface EmailTransportVerificationResult {
  configured: boolean;
  verified: boolean;
  passwordResetSecretConfigured: boolean;
  status: SmtpVerificationStatus;
  message: string;
  checkedAt: string;
  errorCode?: string;
}

export interface EmailConfigurationStatus {
  provider: 'smtp';
  configured: boolean;
  passwordResetSecretConfigured: boolean;
  ready: boolean;
  liveConnectivityVerified: false;
  verificationMode: 'configuration-only';
}

export class EmailConfigurationError extends Error {
  constructor() {
    super('Password reset email service is not configured.');
    this.name = 'EmailConfigurationError';
  }
}

class SmtpVerificationTimeoutError extends Error {
  readonly code = 'ETIMEDOUT';

  constructor() {
    super('SMTP server verification timed out.');
    this.name = 'SmtpVerificationTimeoutError';
  }
}

let testEmailTransportFactory: EmailTransportFactory | null = null;

/**
 * Overrides Nodemailer transport creation in tests so verification and
 * password-reset flows can be tested without network calls or real emails.
 */
export function setEmailTransportFactoryForTests(
  factory: EmailTransportFactory | null,
): void {
  testEmailTransportFactory = factory;
}

function getSmtpConfiguration(): SmtpConfiguration {
  const host = process.env.SMTP_HOST?.trim() ?? '';
  const rawPort = process.env.SMTP_PORT?.trim() ?? '';
  const secureRaw = process.env.SMTP_SECURE?.trim() ?? '';
  const user = process.env.SMTP_USER?.trim() ?? '';
  const password = process.env.SMTP_PASSWORD ?? '';
  const from = process.env.SMTP_FROM?.trim() ?? '';
  const port = Number(rawPort);

  if (
    !host ||
    !rawPort ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !user ||
    !password.trim() ||
    !from ||
    (secureRaw !== 'true' && secureRaw !== 'false')
  ) {
    throw new EmailConfigurationError();
  }

  return {
    host,
    port,
    secure: secureRaw === 'true',
    user,
    password,
    from,
  };
}

function createSmtpTransporter(
  configuration: SmtpConfiguration,
  timeoutMs: number,
): SmtpTransportLike {
  const options: SmtpTransportOptions = {
    host: configuration.host,
    port: configuration.port,
    secure: configuration.secure,
    auth: {
      user: configuration.user,
      pass: configuration.password,
    },
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  };

  if (testEmailTransportFactory) {
    return testEmailTransportFactory(options);
  }

  return nodemailer.createTransport(options);
}

function extractSafeErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }
  const rawCode = (error as { code?: unknown }).code;
  if (typeof rawCode !== 'string') return undefined;
  const trimmed = rawCode.trim().toUpperCase();
  return SAFE_SMTP_ERROR_CODE_REGEX.test(trimmed) ? trimmed : undefined;
}

function classifySmtpVerificationError(error: unknown): {
  status: Exclude<SmtpVerificationStatus, 'verified' | 'unconfigured'>;
  message: string;
  errorCode?: string;
} {
  const code = extractSafeErrorCode(error);
  const responseCode =
    typeof error === 'object' &&
    error !== null &&
    'responseCode' in error &&
    typeof (error as { responseCode?: unknown }).responseCode === 'number'
      ? (error as { responseCode: number }).responseCode
      : undefined;

  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    responseCode === 530
  ) {
    return {
      status: 'auth_failed',
      message: 'SMTP authentication failed. Check the configured SMTP credentials.',
      errorCode: code || 'EAUTH',
    };
  }

  if (
    error instanceof SmtpVerificationTimeoutError ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT'
  ) {
    return {
      status: 'timeout',
      message: 'SMTP verification timed out while waiting for the mail server.',
      errorCode: code || 'ETIMEDOUT',
    };
  }

  return {
    status: 'connection_failed',
    message: 'Unable to connect or negotiate TLS with the configured SMTP server.',
    ...(code ? { errorCode: code } : {}),
  };
}

export function isEmailConfigured(): boolean {
  try {
    getSmtpConfiguration();
    return true;
  } catch {
    return false;
  }
}

export function getEmailConfigurationStatus(): EmailConfigurationStatus {
  const configured = isEmailConfigured();
  const passwordResetSecretConfigured = isPasswordResetSecretConfigured();

  return {
    provider: 'smtp',
    configured,
    passwordResetSecretConfigured,
    ready: configured && passwordResetSecretConfigured,
    liveConnectivityVerified: false,
    verificationMode: 'configuration-only',
  };
}

export function assertEmailConfiguration(): void {
  getSmtpConfiguration();
}

/**
 * Verifies SMTP server connectivity and authentication without sending email.
 * Never exposes SMTP credentials or raw mail server auth payloads.
 */
export async function verifyEmailTransport(options?: {
  timeoutMs?: number;
}): Promise<EmailTransportVerificationResult> {
  const checkedAt = new Date().toISOString();
  const passwordResetSecretConfigured = isPasswordResetSecretConfigured();

  let configuration: SmtpConfiguration;
  try {
    configuration = getSmtpConfiguration();
  } catch {
    return {
      configured: false,
      verified: false,
      passwordResetSecretConfigured,
      status: 'unconfigured',
      message: 'SMTP email transport is not configured.',
      checkedAt,
    };
  }

  const timeoutMs =
    options?.timeoutMs !== undefined && Number.isFinite(options.timeoutMs)
      ? Math.max(1, Math.floor(options.timeoutMs))
      : DEFAULT_SMTP_TIMEOUT_MS;

  const transporter = createSmtpTransporter(configuration, timeoutMs);
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const verifyPromise = Promise.resolve().then(() => transporter.verify());
    verifyPromise.catch(() => {});

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new SmtpVerificationTimeoutError());
      }, timeoutMs);
    });

    await Promise.race([verifyPromise, timeoutPromise]);

    return {
      configured: true,
      verified: true,
      passwordResetSecretConfigured,
      status: 'verified',
      message: 'SMTP connectivity and authentication verified.',
      checkedAt,
    };
  } catch (error: unknown) {
    const classified = classifySmtpVerificationError(error);
    return {
      configured: true,
      verified: false,
      passwordResetSecretConfigured,
      status: classified.status,
      message: classified.message,
      checkedAt,
      ...(classified.errorCode ? { errorCode: classified.errorCode } : {}),
    };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    try {
      transporter.close?.();
    } catch {
      // Ignore cleanup errors after verification settles
    }
  }
}

export async function sendPasswordResetEmail(
  email: string,
  otp: string,
): Promise<void> {
  const configuration = getSmtpConfiguration();
  const transporter = createSmtpTransporter(
    configuration,
    DEFAULT_SMTP_TIMEOUT_MS,
  );

  try {
    await transporter.sendMail({
      from: configuration.from,
      to: email,
      subject: 'Your SERPENTIS password reset code',
      text: `Your SERPENTIS password reset code is ${otp}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
    });
  } finally {
    try {
      transporter.close?.();
    } catch {
      // Ignore cleanup errors after email dispatch
    }
  }
}

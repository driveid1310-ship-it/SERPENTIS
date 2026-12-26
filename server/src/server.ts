import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { assertValidServerEnvironment } from "./config/envValidation.js";
import app from "./app.js";
import connectDB from "./config/database.js";
import http from 'http';
import { setupSocket } from './socket.js';
import {
  emitUnexpectedErrorTelemetry,
  sanitizeErrorMessage,
} from './middleware/errorMiddleware.js';

assertValidServerEnvironment();
await connectDB();

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);
// Render/Cloudflare ALB keep-alive alignment (>60s) to prevent upstream 502 races
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
const io = setupSocket(server);

server.listen(PORT, () => {
  console.log(`SERPENTIS Server running on http://localhost:${PORT}`);
});

let isShuttingDown = false;

async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.info(`[SERPENTIS] Received ${signal}, starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[SERPENTIS] Graceful shutdown timed out, forcing exit.');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await io.close();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    clearTimeout(forceExitTimer);
    console.info('[SERPENTIS] Graceful shutdown complete.');
    process.exit(0);
  } catch (error) {
    console.error('[SERPENTIS] Graceful shutdown error:', error);
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});
process.on('unhandledRejection', (reason: unknown) => {
  const safeMsg = sanitizeErrorMessage(reason);
  console.error(`[SERPENTIS Process] Unhandled promise rejection: ${safeMsg}`);
  emitUnexpectedErrorTelemetry({
    timestamp: new Date().toISOString(),
    source: 'process',
    category: 'unhandledRejection',
    status: 500,
    message: safeMsg,
  });
});
process.on('uncaughtException', (err: Error) => {
  const safeMsg = sanitizeErrorMessage(err);
  console.error(`[SERPENTIS Process] Uncaught exception: ${safeMsg}`);
  emitUnexpectedErrorTelemetry({
    timestamp: new Date().toISOString(),
    source: 'process',
    category: 'uncaughtException',
    status: 500,
    message: safeMsg,
  });
  void gracefulShutdown('uncaughtException');
});
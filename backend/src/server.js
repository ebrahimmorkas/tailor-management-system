// Must be the first import - other modules may read process.env when they load.
import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './config/dbConfig.js';
import { connectRedis, closeRedis } from './config/redisConfig.js';
import logger from './utils/logger.js';
import keepAliveService from './services/keepAliveService.js';

const PORT = process.env.PORT || 5050;

// Errors nobody caught: recorded (FATAL) before the process goes down, so
// they are never lost. After an uncaught exception the process state is
// unknown, so it exits and the process manager restarts it.
process.on('unhandledRejection', (reason) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    logger.logFatal('Unhandled promise rejection', { error });
});

process.on('uncaughtException', async (error) => {
    await logger.logFatal('Uncaught exception - shutting down', { error });
    process.exit(1);
});

await connectDB();

if (process.env.IS_REDIS_SERVER_ON === '1') {
    logger.logInfo('Redis is enabled');
    await connectRedis();
} else {
    logger.logInfo('Redis is disabled - configuration is read from MongoDB on every request');
}

const server = app.listen(PORT, () => {
    logger.logInfo(`Server running on http://localhost:${PORT}`);
});

// Stops Render's free plan from putting the server to sleep (no-op elsewhere).
keepAliveService.startKeepAlive();

// Ctrl+C / platform stop: finish in-flight requests, then close connections.
const shutdown = async (signal) => {
    logger.logInfo(`${signal} received - shutting down`);
    server.close(async () => {
        await closeRedis();
        await mongoose.connection.close();
        process.exit(0);
    });
    // Do not hang forever on a stuck connection.
    setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

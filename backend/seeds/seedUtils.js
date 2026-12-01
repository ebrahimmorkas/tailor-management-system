import 'dotenv/config';
import mongoose from 'mongoose';
import { connectRedis, closeRedis } from '../src/config/redisConfig.js';
import redisService from '../src/services/redisService.js';

// Shared start/finish for every seed script: connect, run, clear the Redis
// keys the seed changed (so the running server picks the change up at once),
// disconnect, and exit with a clear message.
export const runSeed = async (name, seedFn) => {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        if (process.env.IS_REDIS_SERVER_ON === '1') await connectRedis();

        const { message, redisKeysToClear = [] } = (await seedFn()) || {};
        for (const key of redisKeysToClear) await redisService.del(key);

        process.stdout.write(`${name}: ${message || 'done'}\n`);
        await closeRedis();
        await mongoose.connection.close();
        process.exit(0);
    } catch (error) {
        process.stderr.write(`${name} failed: ${error.message}\n`);
        await closeRedis();
        await mongoose.connection.close();
        process.exit(1);
    }
};

// Reads --key=value arguments, e.g. --domain=localhost
export const getArg = (key, fallback = undefined) => {
    const prefix = `--${key}=`;
    const arg = process.argv.find((a) => a.startsWith(prefix));
    return arg ? arg.slice(prefix.length).trim() : fallback;
};

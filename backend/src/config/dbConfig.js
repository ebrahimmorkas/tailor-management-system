import mongoose from 'mongoose';
import logger from '../utils/logger.js';

const connectDB = async () => {
  try {
    const connection = await mongoose.connect(process.env.MONGODB_URI, {
      autoIndex: process.env.NODE_ENV !== 'production',
      maxPoolSize: 20,
      minPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4,
    });
    logger.logInfo('MongoDB connected', {
      host: connection.connection.host,
      database: connection.connection.name
    });
  } catch (error) {
    await logger.logFatal('MongoDB connection failed', { error });
    process.exit(1);
  }
};

export default connectDB;

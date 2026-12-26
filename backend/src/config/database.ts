import mongoose from 'mongoose';
import { config } from './index';

let cachedPromise: Promise<typeof mongoose> | null = null;
let listenersAttached = false;

export const connectDB = async (): Promise<boolean> => {
  if (mongoose.connection.readyState === 1) {
    return true;
  }

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('disconnected', () => {
      cachedPromise = null;
    });
    mongoose.connection.on('error', () => {
      cachedPromise = null;
    });
  }

  if (!cachedPromise) {
    cachedPromise = mongoose.connect(config.database.uri, {
      maxPoolSize: 20,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    }).catch((err) => {
      cachedPromise = null;
      throw err;
    });
  }

  try {
    const conn = await cachedPromise;
    return conn.connection.readyState === 1;
  } catch (error) {
    cachedPromise = null;
    console.error(`Error connecting to MongoDB: ${(error as Error).message}`);
    return false;
  }
};

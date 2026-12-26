import mongoose from 'mongoose';
import { config } from './index';

let cachedPromise: Promise<typeof mongoose> | null = null;
let listenersAttached = false;

export const connectDB = async (): Promise<boolean> => {
  if (mongoose.connection.readyState === 1) {
    return true;
  }

  // Clear stale cachedPromise if socket is disconnected/disconnecting (e.g. after serverless freeze)
  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    cachedPromise = null;
  }

  if (!listenersAttached) {
    listenersAttached = true;
    const resetCache = () => {
      cachedPromise = null;
    };
    mongoose.connection.on('disconnected', resetCache);
    mongoose.connection.on('close', resetCache);
    mongoose.connection.on('error', resetCache);
  }

  const connectOptions: mongoose.ConnectOptions = {
    maxPoolSize: process.env.VERCEL === '1' ? 3 : 20,
    minPoolSize: 1,
    maxIdleTimeMS: 60000,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  };

  const openConnection = () =>
    mongoose.connect(config.database.uri, connectOptions).catch((err) => {
      cachedPromise = null;
      throw err;
    });

  if (!cachedPromise) {
    cachedPromise = openConnection();
  }

  try {
    const conn = await cachedPromise;
    if (conn.connection.readyState === 1) {
      return true;
    }
    // Stale resolved promise after serverless freeze: force one fresh connect
    cachedPromise = openConnection();
    const freshConn = await cachedPromise;
    return freshConn.connection.readyState === 1;
  } catch (error) {
    cachedPromise = null;
    console.error(`Error connecting to MongoDB: ${(error as Error).message}`);
    return false;
  }
};

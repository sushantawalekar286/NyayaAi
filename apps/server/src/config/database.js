import mongoose from 'mongoose';

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let lastConnectionError = null;

export const connectDB = async () => {
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    console.warn('[Database] MONGODB_URI is not configured. Server is running without a database connection.');
    return;
  }

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    lastConnectionError = null;
    console.log(`[Database] MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    lastConnectionError = error.message;
    console.error(`[Database] MongoDB connection error: ${error.message}`);
    // Do not terminate the process; keep the server runnable
  }
};

mongoose.connection.on('connected', () => {
  lastConnectionError = null;
  console.log('[Database] Mongoose event: connected');
});

mongoose.connection.on('error', (err) => {
  lastConnectionError = err.message;
  console.error(`[Database] Mongoose event error: ${err.message}`);
});

mongoose.connection.on('disconnected', () => {
  console.warn('[Database] Mongoose event: disconnected');
});

export const getDatabaseStatus = () => {
  const uriConfigured = Boolean(process.env.MONGODB_URI?.trim());
  const readyState = mongoose.connection.readyState;
  const isConnected = readyState === 1;

  let message = 'MongoDB is disconnected';
  if (!uriConfigured) {
    message = 'MONGODB_URI is not configured in environment variables';
  } else if (isConnected) {
    message = 'MongoDB connection is established and healthy';
  } else if (lastConnectionError) {
    message = `MongoDB connection failed: ${lastConnectionError}`;
  }

  return {
    configured: uriConfigured,
    connected: isConnected,
    status: READY_STATES[readyState] || 'unknown',
    host: isConnected ? mongoose.connection.host : null,
    name: isConnected ? mongoose.connection.name : null,
    message,
  };
};

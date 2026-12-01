import app from './app.js';
import { connectDB } from './config/database.js';
import { seedInitialUsers } from './config/seed.js';
import { attachVoiceWebSocketGateway } from './services/voice.ws.gateway.js';

const PORT = parseInt(process.env.PORT, 10) || 5000;

// Connect to MongoDB and seed demo users if in development
connectDB().then(() => {
  if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
    seedInitialUsers();
  }
});

const server = app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`NyayaAI Node.js Backend Server`);
  console.log(`Running on: http://localhost:${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Health check: http://localhost:${PORT}/api/v1/health`);
  console.log(`===============================================`);
});

const voiceWss = attachVoiceWebSocketGateway(server);

// Graceful shutdown handling
const handleShutdown = (signal) => {
  console.log(`\nReceived ${signal}. Gracefully closing HTTP server...`);
  try {
    voiceWss?.close();
  } catch {
    // ignore
  }
  server.close(() => {
    console.log('HTTP server closed.');
    process.exit(0);
  });

  // Force shutdown after timeout
  setTimeout(() => {
    console.error('Forcefully terminating process after timeout.');
    process.exit(1);
  }, 5000);
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';

// Route imports
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import adminRoutes from './routes/admin.routes.js';
import caseRoutes from './routes/case.routes.js';
import documentRoutes from './routes/document.routes.js';
import legalRoutes from './routes/legal.routes.js';
import adminLegalRoutes from './routes/adminLegal.routes.js';
import chatRoutes from './routes/chat.routes.js';
import judgmentRoutes from './routes/judgment.routes.js';
import researchRoutes from './routes/research.routes.js';
import voiceRoutes from './routes/voice.routes.js';

import { notFoundHandler, errorHandler } from './middleware/error.middleware.js';
import { authMiddleware } from './middleware/auth.middleware.js';
import { requirePermission, roleMiddleware } from './middleware/role.middleware.js';
import {
  chatPrivateResourceBoundary,
  voicePrivateResourceBoundary,
} from './middleware/private-resource-boundary.middleware.js';

// Load environment variables
dotenv.config();

const app = express();

// Security HTTP headers
app.use(helmet());

// Cookie parser with optional secret signing
app.use(cookieParser(process.env.COOKIE_SECRET || 'nyaya-cookie-secret'));

// CORS configuration with strict origin allowlist and credentials support
export const getAllowedOrigins = () => {
  const configured = [
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
    process.env.FRONTEND_URL || '',
  ]
    .map((origin) => origin.trim())
    .filter((origin) => Boolean(origin) && origin !== '*');

  if (process.env.NODE_ENV !== 'production') {
    configured.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }

  return [...new Set(configured)];
};

export const corsOriginValidator = (origin, callback) => {
  // Allow requests with no Origin header (server-to-server, CLI, non-browser clients)
  if (!origin) {
    return callback(null, true);
  }

  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes(origin)) {
    return callback(null, true);
  }

  const err = new Error('CORS policy: Origin is not allowed');
  err.statusCode = 403;
  err.code = 'CORS_ORIGIN_DENIED';
  return callback(err);
};

app.use(
  cors({
    origin: corsOriginValidator,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['Set-Cookie'],
  })
);

// HTTP request logger
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Global API rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests from this IP address, please try again after 15 minutes',
    },
  },
});
app.use('/api', limiter);

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Root welcome route
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    name: 'NyayaAI Backend API',
    version: '0.1.0',
    description: 'AI-Powered Indian Legal Intelligence Platform - Core Node.js API Service',
    endpoints: {
      health: '/api/v1/health',
      auth: '/api/v1/auth',
      users: '/api/v1/users',
      admin: '/api/v1/admin',
      cases: '/api/v1/cases',
      documents: '/api/v1/documents',
    },
  });
});

// Mount /api/v1 modules
app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/admin/legal', adminLegalRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/cases', caseRoutes);
app.use('/api/v1/documents', documentRoutes);
app.use('/api/v1/legal', legalRoutes);
app.use(
  '/api/v1/chat',
  authMiddleware,
  requirePermission('use_legal_chat'),
  chatPrivateResourceBoundary,
  chatRoutes
);
app.use('/api/v1/judgments', judgmentRoutes);
app.use('/api/v1/research', researchRoutes);
app.use(
  '/api/v1/voice',
  authMiddleware,
  roleMiddleware(['Citizen', 'Law Student', 'Lawyer', 'Admin']),
  voicePrivateResourceBoundary,
  voiceRoutes
);

// Catch 404
app.use(notFoundHandler);

// Centralized error handling
app.use(errorHandler);

export default app;

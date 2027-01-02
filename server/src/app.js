import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { mounts } from './routes/index.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

app.use(helmet());
app.use(cors({ origin: env.clientUrl }));
app.use(express.json());

// Routers are registered ONLY through routes/index.js
for (const { path, router } of mounts) {
  app.use(path, router);
}

app.use(notFound);
app.use(errorHandler);

export default app;

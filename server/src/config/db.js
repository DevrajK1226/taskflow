import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

// Workaround: some networks can't resolve Atlas SRV records, so use public DNS
dns.setServers(['8.8.8.8', '1.1.1.1']);

export async function connectDB(options = {}) {
  await mongoose.connect(env.mongoUri, options);
  if (process.env.NODE_ENV !== 'test') console.log('MongoDB connected');
}

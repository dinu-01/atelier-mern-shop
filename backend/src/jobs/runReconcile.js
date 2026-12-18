import mongoose from 'mongoose';
import { assertEnv } from '../config/env.js';
import { connectDb } from '../config/db.js';
import { reconcile } from '../services/order.service.js';

assertEnv();
await connectDb();
console.log('Reconciliation result:', await reconcile());
await mongoose.disconnect();

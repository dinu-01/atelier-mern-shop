import { env, assertEnv } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { reconcile } from './services/order.service.js';
import mongoose from 'mongoose';

try {
  assertEnv();
  await connectDb();
} catch (err) {
  console.error(`\nCould not start: ${err.message}\n`);
  if (/ECONNREFUSED|Server selection/i.test(err.message)) console.error('Is the MongoDB service running? On Windows: open "Services" and start "MongoDB Server".\n');
  process.exit(1);
}

const run = () => reconcile().then((r) => { if (Object.values(r).some(Boolean)) console.log('Reconciled:', r); }).catch((e) => console.error('Reconcile failed:', e.message));
await run();
const timer = setInterval(run, 60000);

const server = createApp().listen(env.port, () => console.log(`API ready on http://localhost:${env.port}/api  (MongoDB ${env.transactions ? 'transactions' : 'standalone mode'})`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { clearInterval(timer); server.close(async () => { await mongoose.disconnect(); process.exit(0); }); });
}

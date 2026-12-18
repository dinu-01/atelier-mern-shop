import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb(uri = env.mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  if (env.transactions) {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      await mongoose.disconnect();
      throw new Error('MONGODB_TRANSACTIONS=true needs a replica set, but this server is standalone. Set MONGODB_TRANSACTIONS=false.');
    }
  }
  // Creates collections and indexes on first start.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  return mongoose.connection;
}

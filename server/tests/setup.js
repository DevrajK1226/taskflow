import mongoose from 'mongoose';
import { beforeAll, afterEach, afterAll } from 'vitest';
import { connectDB } from '../src/config/db.js';
import '../src/models/User.js';
import '../src/models/Organization.js';
import '../src/models/Membership.js';
import '../src/models/Invite.js';

const TEST_DB = 'taskflow_test';

beforeAll(async () => {
  await connectDB({ dbName: TEST_DB });

  // Safety guard: never run (and never delete anything) on a real database
  if (mongoose.connection.name !== TEST_DB) {
    throw new Error(`Refusing to run tests on database "${mongoose.connection.name}"`);
  }

  // Make sure unique indexes exist before tests depend on them
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

// Every test starts with empty collections
afterEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({}))
  );
});

afterAll(async () => {
  await mongoose.disconnect();
});

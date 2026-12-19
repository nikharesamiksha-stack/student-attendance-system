require('dotenv').config({ quiet: true });

const mongoose = require('mongoose');
const { connectDB } = require('./config/db');
const seedAdmin = require('./utils/seedAdmin');
const seedDemo = require('./utils/seedDemo');

async function start() {
  let memoryServer = null;

  // Zero-setup demo mode: starts a temporary MongoDB in memory.
  // Data disappears when the server stops. Never use this in production.
  if (process.env.USE_MEMORY_DB === 'true') {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    process.env.MONGODB_URI = memoryServer.getUri('student_attendance');
    console.log('Demo mode: using a temporary in-memory MongoDB.');
  }

  await connectDB();
  await seedAdmin();

  if (process.env.SEED_DEMO === 'true') {
    await seedDemo();
  }

  // Load the app after the environment (and MONGODB_URI) is ready.
  const createApp = require('./app');
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;

  const server = app.listen(port, () => {
    console.log(`Attendly is running at http://localhost:${port}`);
    if (process.env.SHOW_DEMO_CREDENTIALS === 'true') {
      console.log(`Demo admin: ${process.env.ADMIN_EMAIL} (password is in .env)`);
    }
  });

  server.on('error', async (error) => {
    console.error('Server error:', error.message);
    await mongoose.disconnect().catch(() => {});
    if (memoryServer) await memoryServer.stop().catch(() => {});
    process.exit(1);
  });

  let isShuttingDown = false;
  async function shutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n${signal} received. Closing server...`);

    server.close(async () => {
      await mongoose.disconnect().catch(() => {});
      if (memoryServer) await memoryServer.stop().catch(() => {});
      process.exit(0);
    });

    // Force exit if something hangs.
    setTimeout(() => process.exit(1), 8000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((error) => {
  console.error('Could not start the server:', error.message);
  process.exit(1);
});

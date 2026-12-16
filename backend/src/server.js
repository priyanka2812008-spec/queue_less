const http = require('http');
const app = require('./app');
const env = require('./config/env');
const { connectDatabase } = require('./config/db');
const { initSocket } = require('./services/socketService');
const { seedIfEmpty } = require('./services/seedService');

async function startServer() {
  try {
    await connectDatabase();
    await seedIfEmpty();

    const server = http.createServer(app);
    initSocket(server);

    server.listen(env.port, () => {
      console.log(`\n================================================`);
      console.log(`  QueueLess Backend Server running on port ${env.port}`);
      console.log(`  Health: http://localhost:${env.port}/api/health`);
      console.log(`  Socket.IO: Enabled`);
      console.log(`================================================\n`);
    });
  } catch (err) {
    console.error('[Startup Failed]', err);
    process.exit(1);
  }
}

startServer();

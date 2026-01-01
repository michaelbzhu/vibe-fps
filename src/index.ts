/**
 * Main entry point for the server.
 *
 * This file bootstraps the server using the composition root pattern.
 */

import index from "./index.html";
import { createServer, defaultConfig } from "./server";

// Create and start the server
// Note: index.html is passed separately and handled differently in routes
const { server, shutdown } = createServer(defaultConfig, index);

// Handle graceful shutdown
process.on("SIGINT", () => {
  shutdown();
  process.exit(0);
});

process.on("SIGTERM", () => {
  shutdown();
  process.exit(0);
});

console.log(`Server running at ${server.url}`);

// Entry point. The Web Functions runtime starts `node index.js` from the package root.
//
// Contract with the runtime:
//   - Listen on AWS_LAMBDA_HTTP_ENDPOINT ("host:port") within 10 seconds. PORT is not set.
//   - On SIGTERM you have about 1 second to finish, so close quickly.
// Locally AWS_LAMBDA_HTTP_ENDPOINT is unset, so the server falls back to localhost:3001.

import app from "./app.js";
import { pool } from "./db/pool.js";

// TODO(module-02): listen on AWS_LAMBDA_HTTP_ENDPOINT ("host:port") when it is set.
const endpoint = process.env.AWS_LAMBDA_HTTP_ENDPOINT ?? "localhost:3001";
const separator = endpoint.lastIndexOf(":");
const host = endpoint.slice(0, separator);
const port = Number(endpoint.slice(separator + 1));

const server = app.listen(port, host, () => {
  console.log(`ShopLite API listening on http://${host}:${port}`);
});

process.on("SIGTERM", () => {
  // Stop accepting requests, close database connections, and exit before the 1 second budget.
  setTimeout(() => process.exit(0), 800).unref();
  server.close();
  pool?.end().catch(() => {});
});

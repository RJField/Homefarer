import { env } from "./env";
import { startServer } from "./server";

startServer(env.PORT, (info) => {
  console.log(`Homefarer server listening on http://localhost:${info.port}`);
});

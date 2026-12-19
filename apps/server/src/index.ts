import { backupConfig, scheduleBackups } from "./backup";
import { env } from "./env";
import { startServer } from "./server";
import { serverVersion } from "./version";
import { startWatchdog } from "./watchdog";

startServer(env.PORT, (info) => {
  console.log(`Homefarer ${serverVersion} listening on http://localhost:${info.port}`);
});

// Nightly database backups, when BACKUP_DIR is set (the Docker setup sets it).
scheduleBackups(env.DATABASE_URL, backupConfig());

// Restarts the server when it gets stuck, rather than leaving it unreachable (see src/watchdog.ts).
startWatchdog();

// Runs once when a server instance starts. Checks the environment and logs what is wrong, by field name only,
// never a value. It never throws: a bad variable must not take the whole site down, and each route already
// fails safely on its own when the config it needs is missing.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("@/lib/env");
  const { errors, warnings } = checkEnv(process.env);
  for (const message of errors) console.error(`[env] ${message}`);
  for (const message of warnings) console.warn(`[env] ${message}`);
}

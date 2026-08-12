/**
 * Loads `.env.local` into process.env. MUST be the first import in any
 * standalone script so that lib modules see env vars at evaluation time.
 *
 * Usage:
 *   import "./_loadenv";
 */
try {
  process.loadEnvFile?.(".env.local");
} catch {
  /* no .env.local — env may already be set externally */
}

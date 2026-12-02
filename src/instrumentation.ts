// Runs once when the server starts: begins checking for due reminders (Node.js server only).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}

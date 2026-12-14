const [, , tool, argsJson, explicitSession] = process.argv;
const port = process.env.MOCKUP_MAPS_PORT || '4173';
const base = process.env.MOCKUP_MAPS_URL || 'http://127.0.0.1:' + port;
const usage = 'Usage: node agent.mjs observe|act|expect|restore|fork [args JSON] [session ID]';

try {
  if (!tool) throw new Error(usage);
  const args = argsJson ? JSON.parse(argsJson) : {};
  let session = explicitSession || process.env.MOCKUP_MAPS_SESSION;
  if (!session) {
    const response = await fetch(new URL('/api/sessions', base));
    const { sessions, error } = await response.json();
    if (!response.ok) throw new Error(error + ' Set MOCKUP_MAPS_SESSION.');
    if (sessions.length !== 1) {
      throw new Error(sessions.length
        ? 'Copy the session ID from the browser tab you want to drive.'
        : 'Open the workspace in a browser before calling an agent tool.');
    }
    [session] = sessions;
  }
  const response = await fetch(new URL('/api/tools', base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session, tool, args }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error);
  console.log(JSON.stringify(payload.result, null, 2));
  if (payload.result.passed === false) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

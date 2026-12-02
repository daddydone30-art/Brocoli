ROLLFLIP - ENZONIC NODE DEPLOYMENT

Upload the contents of this ZIP as the project root (package.json and server.js must be at the root).
Runtime: Node.js 18+
Start command: npm start

Required environment variables:
- OWNER_PASSWORD: set a strong owner-panel password.
- ROBLOX_WORKER_URL: https://rollflip-roblox-api.yougotproblem29.workers.dev
- DATA_FILE (optional): persistent database path. Default: ./data/rollflip.json

USER REGISTRY:
- Supabase public.users is the persistent account database; public.audit stores owner actions.
- Every successful registration is upserted by Roblox ID.
- The owner panel reads accounts through GET /api/admin/users.
- The server does not use the local JSON users.js store; configure Supabase and run SUPABASE-SETUP.sql.

Registration flow:
1. Browser checks the Roblox bio with the Worker.
2. Server independently checks the Roblox bio again.
3. Server saves the user, then issues the login token.
The server logs [register] request received and [register] user saved to help identify where a registration stops.

IMPORTANT:
If the button still remains pending, open browser DevTools > Network, select POST /api/register and inspect its Response and Timing. The exact response/error is required to identify an external hosting or Worker connectivity issue. A users.js file cannot make a failed /api/register request succeed by itself.

RAILWAY NOTES:
- The server starts listening immediately; Supabase initialization happens in the background. This avoids platform cold-start timeouts caused by waiting for the database before opening the HTTP port.
- GET /healthz reports database=connecting until Supabase is ready. Registration returns HTTP 503 until the database connection succeeds.
- Use a Railway Node service from this GitHub repository. Do not commit secrets or .env files.

SITE LAUNCH CONTROL:
- Deploy the launch-countdown branch, then run SITE-LAUNCH-MIGRATION.sql in the SAME Supabase project configured for this server.
- The migration stamps a permanent launch start time. The public countdown runs for exactly 7 days from that timestamp.
- After 7 days, the Node server blocks public pages and public APIs until the authenticated owner approves release in /owner > Launch control.
- The site does not auto-publish or auto-unlock when the countdown reaches zero. Owner approval is required.
- Re-locking the site is also available from the owner panel.

ROLLFLIP ON RAILWAY + EXISTING SUPABASE

1. Extract this ZIP. Upload the FILES INSIDE it to the root of a new GitHub repository (server.js and package.json must be at repository root).
2. In Railway, New Project > Deploy from GitHub Repo, then select that repository.
3. In Railway Variables add OWNER_PASSWORD, OWNER_ROBLOX_ID, SUPABASE_URL, SUPABASE_SECRET_KEY, ROBLOX_WORKER_URL.
4. Set Start Command to: npm start
5. In Supabase SQL Editor run SUPABASE-SETUP.sql (the original users table must already exist).
6. Deploy. Visit /healthz. It should show database=connected.

Never commit Supabase secret keys, service-role keys, or .env files. The secret key belongs only in Railway Variables.

This package does not include a Firebase migration. It reuses the Supabase project already created for RollFlip.

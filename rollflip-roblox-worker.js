/**
 * RollFlip Roblox Bio Verification Worker
 *
 * Deploy as a Cloudflare Worker. No secrets are needed: this only reads public Roblox
 * username/profile/avatar endpoints. Configure ALLOWED_ORIGIN to your deployed site URL.
 */
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGIN || "*").split(",").map(x => x.trim()).filter(Boolean);
  const allowOrigin = allowed.includes("*") ? "*" : (allowed.includes(origin) ? origin : "null");
  return {
    "access-control-allow-origin": allowOrigin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };
}
function json(request, env, data, status=200) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...cors(request, env) } });
}
async function roblox(url, init={}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, {
      ...init, signal: controller.signal,
      headers: { "accept": "application/json", ...(init.headers || {}) }
    });
    if (!response.ok) {
      if (response.status === 404) return null;
      throw new Error(`Roblox API returned ${response.status}`);
    }
    return await response.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error("Roblox API timed out");
    throw e;
  } finally { clearTimeout(timer); }
}
async function lookup(username) {
  const result = await roblox("https://users.roblox.com/v1/usernames/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ usernames: [username], excludeBannedUsers: false })
  });
  const user = result?.data?.find(x => x.name?.toLowerCase() === username.toLowerCase());
  return user ? { id: String(user.id), name: user.name, displayName: user.displayName || user.name } : null;
}
async function profile(userId) {
  return roblox(`https://users.roblox.com/v1/users/${encodeURIComponent(userId)}`);
}
async function handle(request, env) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request, env) });
  if (url.pathname === "/api/lookup" && request.method === "POST") {
    let body; try { body = await request.json(); } catch { return json(request, env, { error: "Invalid JSON body" }, 400); }
    const username = String(body.username || "").trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return json(request, env, { error: "Enter a valid Roblox username." }, 400);
    try {
      const user = await lookup(username);
      return user ? json(request, env, user) : json(request, env, { error: "Roblox user not found." }, 404);
    } catch (e) { return json(request, env, { error: `Could not look up Roblox user: ${e.message}` }, 502); }
  }
  if (url.pathname === "/api/verify" && request.method === "POST") {
    let body; try { body = await request.json(); } catch { return json(request, env, { error: "Invalid JSON body" }, 400); }
    const userId = String(body.userId || "");
    const code = String(body.code || "");
    if (!/^\d{1,20}$/.test(userId) || !/^RF-[A-F0-9]{6}$/i.test(code)) {
      return json(request, env, { error: "Invalid verification request." }, 400);
    }
    try {
      const user = await profile(userId);
      if (!user) return json(request, env, { error: "Roblox profile not found." }, 404);
      const rawDescription = String(user.description || "");
      const description = rawDescription.toUpperCase();
      const verified = description.includes(code.toUpperCase());
      // Roblox may replace filtered bio text with hashes. Report this separately
      // so the website can explain why the code is not being detected.
      const filtered = !verified && /#{3,}/.test(rawDescription);
      return json(request, env, { verified, filtered, userId, username: user.name });
    } catch (e) { return json(request, env, { error: `Could not check the Roblox bio: ${e.message}` }, 502); }
  }
  if (url.pathname === "/api/avatar" && request.method === "GET") {
    const userId = url.searchParams.get("userId") || "";
    if (!/^\d{1,20}$/.test(userId)) return json(request, env, { error: "Invalid Roblox user ID." }, 400);
    try {
      const data = await roblox(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(userId)}&size=150x150&format=Png&isCircular=true`);
      return json(request, env, { imageUrl: data?.data?.[0]?.imageUrl || null });
    } catch (e) { return json(request, env, { error: `Could not load avatar: ${e.message}` }, 502); }
  }
  return json(request, env, { error: "Not found" }, 404);
}
export default { fetch: handle };

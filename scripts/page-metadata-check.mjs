// Verify the actual production HTML, including dynamic course metadata.
// Run after `next build --webpack`.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";

const probe = net.createServer();
probe.listen(0, "127.0.0.1"); await once(probe, "listening");
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { log = (log + chunk).slice(-4000); });
const base = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { await fetch(base + "/favicon.ico"); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  assert(ready, "Production server did not start: " + log);
  for (const route of ["/admin", "/student/dashboard", "/teacher/dashboard", "/lesson/test"]) {
    const response = await fetch(base + route, { redirect: "manual" });
    assert([302, 303, 307, 308].includes(response.status), `${route} must reject anonymous access`);
    assert.match(response.headers.get("location"), /\/login/);
  }
  const notifications = await fetch(base + "/api/notifications");
  assert.equal(notifications.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await notifications.json(), { notifications: [], unreadCount: 0 });
  console.log("PASS protected routes redirect anonymous visitors and notification data is not publicly cached");
  const descriptions = new Set();
  for (const route of ["/", "/company", "/courses", "/courses/piano", "/courses/acoustic-guitar", "/book-trial", "/contact-us", "/blog", "/login", "/signup", "/forgot-password", "/reset-password", "/thank-you"]) {
    const response = await fetch(base + route, { headers: { "User-Agent": "Googlebot" }, signal: AbortSignal.timeout(60000) });
    assert.equal(response.status, 200, route);
    const html = await response.text();
    const tags = [...html.matchAll(/<meta\s+name="description"\s+content="([^"]*)"[^>]*>/g)];
    assert.equal(tags.length, 1, `${route} must have exactly one description`);
    const description = tags[0][1];
    assert(description.length > 20, `${route} description is missing`);
    assert(!descriptions.has(description), `${route} repeats another page's description`);
    descriptions.add(description);
    assert(!description.includes("personalized 1:1 classes. Explore instruments"), `${route} inherited the old homepage description`);
    assert.match(html, /<title>[^<]+<\/title>/);
    console.log(`PASS ${route}: unique description (${description.length} HTML characters)`);
  }
} finally {
  if (child.exitCode === null) { const exited = once(child, "exit"); child.kill(); await exited; }
}

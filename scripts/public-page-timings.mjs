// Read-only HTTP timings; never logs cookies or response contents.
const origin = process.argv[2] || 'https://www.gandharvaschoolofmusic.com';
for (const pathname of ['/', '/courses', '/login']) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = performance.now();
    const response = await fetch(new URL(pathname, origin), { signal: AbortSignal.timeout(30_000) });
    const ttfbMs = Math.round(performance.now() - started);
    const body = await response.arrayBuffer();
    console.log(JSON.stringify({
      pathname, attempt, status: response.status, ttfbMs,
      totalMs: Math.round(performance.now() - started), htmlKB: Math.round(body.byteLength / 1024),
      region: response.headers.get('x-vercel-id'), cache: response.headers.get('x-vercel-cache'),
    }));
  }
}

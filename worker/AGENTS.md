# Garmin proxy

- Keep worker/garmin.js stateless. Validate the exact origin against ORIGINS
  in worker/wrangler.toml before preflight or forwarding. Preserve origin-specific
  CORS, `Vary: Origin` and `Cache-Control: no-store`.
- Keep the upstream host fixed. Allow only the required method and anchored
  path for each endpoint. Forward only Authorization and Accept request headers.
  Never log credentials, health data or raw upstream responses.
- Coordinate endpoint changes with src/garmin.tsx and src/core/garmin.ts.
  Use mocked fetch and sanitized fixtures in src/core/garmin-fixtures/ for tests.
  The live scripts/garmin-shapes.mjs script sends a key to the supplied proxy
  and rewrites fixtures. Routine tests need no key.
- Run `npm test -- worker/garmin.test.js src/garmin.test.tsx src/core/garmin.test.ts`.
  For allowlist changes, test successful forwarding and verify rejected requests
  never reach upstream.

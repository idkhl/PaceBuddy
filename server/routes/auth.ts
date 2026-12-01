import crypto from "crypto";
import { Router } from "express";
import {
  COOKIE_OPTIONS,
  PORT,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  STATE_COOKIE,
  STATE_TTL_MS,
} from "../config.ts";
import { describeError, readSession, type Store } from "../middleware.ts";
import { exchangeAuthorizationCode } from "../services/strava.ts";

/** Small HTML page used as the OAuth popup result. Never interpolate user input in here. */
function oauthResultPage(type: "OAUTH_AUTH_SUCCESS" | "OAUTH_AUTH_ERROR", message: string) {
  return `<!doctype html>
<html><body>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: ${JSON.stringify(type)} }, window.location.origin);
      window.close();
    } else {
      window.location.href = '/';
    }
  </script>
  <p>${message}</p>
</body></html>`;
}

export function createAuthRouter(store: Store) {
  const router = Router();

  router.get("/api/auth/url", (_req, res) => {
    const clientId = process.env.STRAVA_CLIENT_ID;
    if (!clientId) {
      return res.status(500).json({ error: "STRAVA_CLIENT_ID not configured" });
    }

    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    const redirectUri = `${appUrl}/auth/callback`;

    // Anti-CSRF: random state bound to this browser, checked in the callback.
    const state = crypto.randomBytes(16).toString("base64url");
    res.cookie(STATE_COOKIE, state, { ...COOKIE_OPTIONS, maxAge: STATE_TTL_MS });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "read,activity:read_all,profile:read_all",
      state,
    });

    res.json({ url: `https://www.strava.com/oauth/authorize?${params.toString()}` });
  });

  router.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
    const { code, error, state } = req.query;
    const expectedState = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, COOKIE_OPTIONS);

    if (error) {
      // Do not echo `error` back: it is attacker-controlled (reflected XSS).
      return res.send(oauthResultPage("OAUTH_AUTH_ERROR", "Authentication failed or was cancelled."));
    }

    if (!expectedState || typeof state !== "string" || state !== expectedState) {
      return res
        .status(400)
        .send(oauthResultPage("OAUTH_AUTH_ERROR", "Invalid authentication state. Please try again."));
    }

    if (!code || typeof code !== "string") {
      return res.status(400).send("Missing authorization code");
    }

    try {
      const tokens = await exchangeAuthorizationCode(code);
      const sessionId = crypto.randomBytes(32).toString("base64url");
      store.sessions.set(sessionId, tokens, SESSION_TTL_MS);

      res.cookie(SESSION_COOKIE, sessionId, { ...COOKIE_OPTIONS, maxAge: SESSION_TTL_MS });
      res.send(
        oauthResultPage(
          "OAUTH_AUTH_SUCCESS",
          "Authentication successful. This window should close automatically.",
        ),
      );
    } catch (err) {
      console.error("Error exchanging token:", describeError(err));
      res.status(500).send("Failed to exchange authorization code");
    }
  });

  router.get("/api/auth/status", (req, res) => {
    const { session } = readSession(store, req);
    res.json({ authenticated: Boolean(session?.athlete_id) });
  });

  router.post("/api/auth/logout", (req, res) => {
    const sessionId = req.cookies?.[SESSION_COOKIE];
    if (typeof sessionId === "string") {
      store.sessions.delete(sessionId);
    }
    res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    res.json({ success: true });
  });

  return router;
}

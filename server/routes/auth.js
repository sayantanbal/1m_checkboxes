const express = require("express");
const passport = require("passport");
const { Strategy: GoogleStrategy } = require("passport-google-oauth20");

function buildSafeUser(profile) {
  return {
    id: profile.id,
    name: profile.displayName || "Anonymous User",
    email: profile.emails?.[0]?.value || "",
    avatarUrl: profile.photos?.[0]?.value || "",
  };
}

function configurePassport(env) {
  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((user, done) => done(null, user));

  const credentialsReady = Boolean(
    env.googleClientId && env.googleClientSecret && env.googleCallbackUrl,
  );
  if (credentialsReady && !passport._strategy("google")) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: env.googleClientId,
          clientSecret: env.googleClientSecret,
          callbackURL: env.googleCallbackUrl,
        },
        (_accessToken, _refreshToken, profile, done) => {
          done(null, buildSafeUser(profile));
        },
      ),
    );
  }

  return { credentialsReady };
}

function createAuthRouter(env, credentialsReady) {
  const router = express.Router();

  router.get("/login", (request, response, next) => {
    if (!credentialsReady) {
      if (env.enableDevLogin) {
        return response.redirect("/auth/dev-login");
      }

      return response.status(503).send(`
        <html>
          <head><title>Auth not configured</title></head>
          <body style="font-family: sans-serif; padding: 32px;">
            <h1>Authentication is not configured</h1>
            <p>Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_CALLBACK_URL to enable OAuth login.</p>
          </body>
        </html>
      `);
    }

    return passport.authenticate("google", {
      scope: ["profile", "email"],
      prompt: "select_account",
    })(request, response, next);
  });

  router.get(
    "/google/callback",
    passport.authenticate("google", {
      failureRedirect: "/?auth=failed",
      session: true,
    }),
    (request, response) => {
      request.session.user = request.user;
      request.session.save(() => response.redirect("/?auth=success"));
    },
  );

  router.post("/logout", (request, response) => {
    request.logout(() => {
      request.session.destroy(() => {
        response.clearCookie("connect.sid");
        response.json({ ok: true });
      });
    });
  });

  if (env.enableDevLogin) {
    router.get("/dev-login", (request, response) => {
      const user = {
        id: "dev-user",
        name: env.devLoginName,
        email: env.devLoginEmail,
        avatarUrl: env.devLoginAvatar,
      };

      request.session.user = user;
      request.login(user, () => {
        request.session.save(() => response.redirect("/?auth=dev"));
      });
    });
  }

  router.get("/status", (request, response) => {
    response.json({
      configured: credentialsReady || env.enableDevLogin,
      authenticated: Boolean(request.session?.user),
      user: request.session?.user || null,
    });
  });

  return router;
}

module.exports = { createAuthRouter, configurePassport };

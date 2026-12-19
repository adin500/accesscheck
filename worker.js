
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/diagnostic") {
      return Response.json({
        worker: "AccessCheck",
        status: "running",
        browserlessTokenDetected: Boolean(env.BROWSERLESS_TOKEN),
        assetsAvailable: Boolean(env.ASSETS)
      });
    }

    if (url.pathname !== "/api/scan") {
      return env.ASSETS.fetch(request);
    }

    return Response.json({
      success: false,
      error: "Diagnostic mode is active. Browser connection has not been tested yet."
    }, { status: 503 });
  }
};

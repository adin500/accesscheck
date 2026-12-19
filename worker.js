
import puppeteer from "@cloudflare/puppeteer";
import axe from "axe-core";

function validateUrl(value) {
  let target;

  try {
    target = new URL(value);
  } catch {
    throw new Error("Please enter a valid website URL.");
  }

  if (!["http:", "https:"].includes(target.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are supported.");
  }

  if (target.username || target.password) {
    throw new Error("URLs containing login credentials are not allowed.");
  }

  const host = target.hostname.toLowerCase();

  if (
    !host.includes(".") ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    host.endsWith(".invalid") ||
    host.endsWith(".example") ||
    host.includes(":") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    /^\d+$/.test(host)
  ) {
    throw new Error("This hostname is not allowed.");
  }

  if (target.port && target.port !== "80" && target.port !== "443") {
    throw new Error("Only standard HTTP and HTTPS ports are allowed.");
  }

  target.hash = "";
  return target;
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== "/api/scan") {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "POST") {
      return json({ success: false, error: "Use POST." }, 405);
    }

    let browser;
    let browserLimits = null;

    try {
      const length = Number(request.headers.get("content-length") || 0);

      if (length > 10000) {
        throw new Error("Request is too large.");
      }

      const body = await request.json();

      if (
        typeof body.url !== "string" ||
        body.url.length > 2048
      ) {
        throw new Error("Please provide a valid website URL.");
      }

      const target = validateUrl(body.url);

      // DIAGNOSTICS: Check Cloudflare browser availability.
     browser = await puppeteer.connect({
  browserWSEndpoint:
    `wss://production-sfo.browserless.io?token=${encodeURIComponent(env.BROWSERLESS_TOKEN)}`
});
      const diagnostics = {
        activeSessions: browserLimits.activeSessions?.length ?? null,
        maxConcurrentSessions: browserLimits.maxConcurrentSessions ?? null,
        allowedBrowserAcquisitions:
          browserLimits.allowedBrowserAcquisitions ?? null,
        timeUntilNextAllowedBrowserAcquisition:
          browserLimits.timeUntilNextAllowedBrowserAcquisition ?? null
      };

      console.log("ACCESSCHECK BROWSER DIAGNOSTICS:", diagnostics);

      if (
        browserLimits.allowedBrowserAcquisitions === 0 ||
        (browserLimits.timeUntilNextAllowedBrowserAcquisition ?? 0) > 0
      ) {
        return json({
          success: false,
          error: "Cloudflare is currently limiting new browser sessions.",
          diagnostics
        }, 429);
      }

      // Launch browser
      const page = await browser.newPage();

      page.setDefaultNavigationTimeout(20000);
      page.setDefaultTimeout(15000);

      // Check browser requests and redirects.
      await page.setRequestInterception(true);

      page.on("request", async (browserRequest) => {
        try {
          validateUrl(browserRequest.url());
          await browserRequest.continue();
        } catch {
          await browserRequest.abort();
        }
      });

      const response = await page.goto(target.href, {
        waitUntil: "domcontentloaded",
        timeout: 20000
      });

      if (!response) {
        throw new Error("The website did not return a response.");
      }

      if (!response.ok()) {
        throw new Error(
          `Website returned HTTP ${response.status()}.`
        );
      }

      const finalUrl = validateUrl(page.url());

      const contentType = response.headers()["content-type"] || "";

      if (!contentType.includes("text/html")) {
        throw new Error("The URL did not return an HTML page.");
      }

      // Inject axe-core.
      await page.addScriptTag({
        content: axe.source
      });

      // Run accessibility audit.
      const results = await page.evaluate(async () => {
        const result = await axe.run(document, {
          runOnly: {
            type: "tag",
            values: [
              "wcag2a",
              "wcag2aa",
              "wcag21a",
              "wcag21aa",
              "wcag22aa",
              "best-practice"
            ]
          }
        });

        return {
          violations: result.violations,
          passes: result.passes.length,
          incomplete: result.incomplete.length
        };
      });

      const issues = results.violations.map((violation) => ({
        type: violation.impact || "moderate",
        impact: violation.impact,
        message: violation.help,
        description: violation.description,
        helpUrl: violation.helpUrl,
        element:
          violation.nodes[0]?.target?.join(", ") || "Unknown element",
        tags: violation.tags,
        affectedElements: violation.nodes.length,
        nodes: violation.nodes.map((node) => ({
          element: node.target.join(", "),
          html: node.html,
          failureSummary: node.failureSummary
        }))
      }));

      const errors = issues.filter(
        issue =>
          issue.impact === "critical" ||
          issue.impact === "serious"
      ).length;

      const affectedElements = issues.reduce(
        (total, issue) => total + issue.affectedElements,
        0
      );

      return json({
        success: true,
        scannedUrl: finalUrl.href,
        summary: {
          totalIssues: issues.length,
          errors,
          affectedElements,
          passes: results.passes,
          incomplete: results.incomplete
        },
        issues,
        engine: "axe-core",
        note:
          "Automated accessibility testing only. Manual testing is still required for a complete WCAG audit."
      });

    } catch (error) {
      const isRateLimit =
        String(error.message).includes("429") ||
        String(error.message).toLowerCase().includes("rate limit");

      console.error("ACCESSCHECK SCAN ERROR:", error);

      return json({
        success: false,
        error: isRateLimit
          ? "Cloudflare Browser Run rate limit reached."
          : error.message || "Unable to scan this website.",
        diagnostics: browserLimits ? {
          activeSessions: browserLimits.activeSessions?.length ?? null,
          maxConcurrentSessions: browserLimits.maxConcurrentSessions ?? null,
          allowedBrowserAcquisitions:
            browserLimits.allowedBrowserAcquisitions ?? null,
          timeUntilNextAllowedBrowserAcquisition:
            browserLimits.timeUntilNextAllowedBrowserAcquisition ?? null
        } : null
      }, isRateLimit ? 429 : 400);

    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch (error) {
          console.error("BROWSER CLEANUP ERROR:", error);
        }
      }
    }
  }
};

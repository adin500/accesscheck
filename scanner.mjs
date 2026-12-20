
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { validateUrl, isPrivateAddress } from "./url-validation.mjs";

const require = createRequire(import.meta.url);

const axeSource = readFileSync(
  require.resolve("axe-core/axe.min.js"),
  "utf8"
);

async function getPinnedAddress(target) {
  const hostname = target.hostname
    .replace(/^\[/, "")
    .replace(/\]$/, "");

  const version = isIP(hostname);

  if (version) {
    if (isPrivateAddress(hostname)) {
      throw new Error("Private IP addresses cannot be scanned.");
    }

    return null;
  }

  let addresses;

  try {
    addresses = await lookup(hostname, {
      all: true,
      verbatim: true
    });
  } catch {
    throw new Error("Unable to resolve website hostname.");
  }

  if (
    !addresses.length ||
    addresses.some(entry => isPrivateAddress(entry.address))
  ) {
    throw new Error(
      "Website resolves to a restricted IP address."
    );
  }

  // Prefer IPv4 when available.
  const selected =
    addresses.find(entry => isIP(entry.address) === 4) ||
    addresses.find(entry => isIP(entry.address) === 6);

  if (!selected) {
    throw new Error("No usable public IP address was found.");
  }

  return selected.address;
}

async function main() {
  let report;
  let browser;

  try {
    const target = await validateUrl(process.env.TARGET_URL);

    const pinnedAddress = await getPinnedAddress(target);

    let resolverRules = "";

    if (pinnedAddress) {
      const formattedAddress =
        isIP(pinnedAddress) === 6
          ? `[${pinnedAddress}]`
          : pinnedAddress;

      const hostname = target.hostname
        .replace(/^\[/, "")
        .replace(/\]$/, "");

      resolverRules =
        `MAP ${hostname} ${formattedAddress}, MAP * ~NOTFOUND`;
    }

    browser = await chromium.launch({
      headless: true,
      args: resolverRules
        ? [`--host-resolver-rules=${resolverRules}`]
        : []
    });

    const context = await browser.newContext({
      viewport: {
        width: 1365,
        height: 900
      },
      serviceWorkers: "block"
    });

    const page = await context.newPage();

    page.setDefaultNavigationTimeout(30000);
    page.setDefaultTimeout(15000);

    // Only allow requests to the original website origin.
    await page.route("**/*", async route => {
      try {
        const requestUrl = new URL(route.request().url());

        if (
          !["http:", "https:"].includes(requestUrl.protocol) ||
          requestUrl.origin !== target.origin ||
          requestUrl.username ||
          requestUrl.password
        ) {
          return await route.abort();
        }

        await route.continue();
      } catch {
        await route.abort();
      }
    });

    const response = await page.goto(target.href, {
      waitUntil: "domcontentloaded",
      timeout: 30000
    });

    if (!response || !response.ok()) {
      throw new Error(
        `Website returned HTTP ${response?.status() ?? "no response"}.`
      );
    }

    await page.addScriptTag({
      content: axeSource
    });

    const audit = await page.evaluate(async () => {
      const results = await axe.run(document, {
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
        title: document.title,

        violations: results.violations.map(item => ({
          id: item.id,
          impact: item.impact,
          message: item.help,
          description: item.description,
          helpUrl: item.helpUrl,
          tags: item.tags,
          affectedElements: item.nodes.length,

          elements: item.nodes.map(node => ({
            selector: node.target,
            html: node.html,
            failureSummary: node.failureSummary
          }))
        })),

        passes: results.passes.length,
        incomplete: results.incomplete.length,
        inapplicable: results.inapplicable.length
      };
    });

    const affectedElements = audit.violations.reduce(
      (total, item) => total + item.affectedElements,
      0
    );

    report = {
      success: true,

      scannedUrl: page.url(),
      pageTitle: audit.title,
      scannedAt: new Date().toISOString(),
      engine: "axe-core",

      summary: {
        totalIssues: audit.violations.length,

        critical: audit.violations.filter(
          x => x.impact === "critical"
        ).length,

        serious: audit.violations.filter(
          x => x.impact === "serious"
        ).length,

        moderate: audit.violations.filter(
          x => x.impact === "moderate"
        ).length,

        minor: audit.violations.filter(
          x => x.impact === "minor"
        ).length,

        affectedElements,
        passes: audit.passes,
        incomplete: audit.incomplete,
        inapplicable: audit.inapplicable
      },

      issues: audit.violations,

      note:
        "Automated accessibility testing only. Manual testing is required for a complete WCAG assessment."
    };

    await context.close();

  } catch (error) {
    report = {
      success: false,
      error: error.message || "Accessibility scan failed.",
      scannedAt: new Date().toISOString()
    };

  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  writeFileSync(
    "report.json",
    JSON.stringify(report, null, 2)
  );

  console.log(JSON.stringify(report, null, 2));

  if (!report.success) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  const report = {
    success: false,
    error: error.message || "Scanner failed."
  };

  writeFileSync(
    "report.json",
    JSON.stringify(report, null, 2)
  );

  console.error(error);
  process.exitCode = 1;
});

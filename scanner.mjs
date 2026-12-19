
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(
  require.resolve("axe-core/axe.min.js"),
  "utf8"
);

function isPrivateAddress(ip) {
  if (isIP(ip) === 4) {
    const p = ip.split(".").map(Number);
    return (
      p[0] === 0 || p[0] === 10 || p[0] === 127 ||
      p[0] >= 224 || p[0] === 169 && p[1] === 254 ||
      p[0] === 172 && p[1] >= 16 && p[1] <= 31 ||
      p[0] === 192 && p[1] === 168 ||
      p[0] === 100 && p[1] >= 64 && p[1] <= 127
    );
  }

  if (isIP(ip) === 6) {
    const value = ip.toLowerCase();
    return (
      value === "::" || value === "::1" ||
      value.startsWith("fc") || value.startsWith("fd") ||
      value.startsWith("fe8") || value.startsWith("fe9") ||
      value.startsWith("fea") || value.startsWith("feb") ||
      value.startsWith("::ffff:")
    );
  }

  return true;
}

async function validateUrl(value) {
  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Please enter a valid website URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP and HTTPS websites are allowed.");
  }

  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not allowed.");
  }

  if (
    !url.hostname.includes(".") &&
    isIP(url.hostname) === 0
  ) {
    throw new Error("Invalid website hostname.");
  }

  if (
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    url.hostname.endsWith(".local") ||
    url.hostname.endsWith(".internal") ||
    url.hostname.endsWith(".test")
  ) {
    throw new Error("Private websites cannot be scanned.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");

  if (isIP(host)) {
    if (isPrivateAddress(host)) {
      throw new Error("Private IP addresses cannot be scanned.");
    }
  } else {
    const addresses = await lookup(host, { all: true });

    if (!addresses.length || addresses.some(
      entry => isPrivateAddress(entry.address)
    )) {
      throw new Error("Website resolves to a restricted IP address.");
    }
  }

  url.hash = "";
  return url;
}

async function main() {
  const target = await validateUrl(process.env.TARGET_URL);

  let browser;
  let report;

  try {
    browser = await chromium.launch({ headless: true });

    const page = await browser.newPage({
      viewport: { width: 1365, height: 900 }
    });

    page.setDefaultNavigationTimeout(30000);
    page.setDefaultTimeout(15000);

    await page.route("**/*", async route => {
      try {
        const requestUrl = await validateUrl(route.request().url());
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

    await page.addScriptTag({ content: axeSource });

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
        critical: audit.violations.filter(x => x.impact === "critical").length,
        serious: audit.violations.filter(x => x.impact === "serious").length,
        moderate: audit.violations.filter(x => x.impact === "moderate").length,
        minor: audit.violations.filter(x => x.impact === "minor").length,
        affectedElements,
        passes: audit.passes,
        incomplete: audit.incomplete,
        inapplicable: audit.inapplicable
      },
      issues: audit.violations,
      note: "Automated accessibility testing only. Manual testing is required for a complete WCAG assessment."
    };
  } catch (error) {
    report = {
      success: false,
      error: error.message || "Accessibility scan failed.",
      scannedAt: new Date().toISOString()
    };
  } finally {
    if (browser) await browser.close();
  }

  writeFileSync("report.json", JSON.stringify(report, null, 2));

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

  writeFileSync("report.json", JSON.stringify(report, null, 2));
  console.error(error);
  process.exitCode = 1;
});

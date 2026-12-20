
const GITHUB_OWNER = "adin500";
const GITHUB_REPO = "accesscheck";
const WORKFLOW_FILE = "accessibility-scan.yml";
const GITHUB_API = "https://api.github.com";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

async function githubRequest(path, token, options = {}) {
  return fetch(`${GITHUB_API}${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "AccessCheck-Web",
      ...options.headers
    }
  });
}

function validateTarget(value) {
  if (typeof value !== "string" || value.length > 2048) {
    throw new Error("Please enter a valid website URL.");
  }

  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Please enter a valid website URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are allowed.");
  }

  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not allowed.");
  }

  const host = url.hostname.toLowerCase();

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test")
  ) {
    throw new Error("Private websites cannot be scanned.");
  }

  return url.href;
}

async function startScan(request, env) {
  const body = await request.json();
  const targetUrl = validateTarget(body.target_url);
  const requestId = body.request_id;

  if (
    typeof requestId !== "string" ||
    !/^[a-f0-9-]{36}$/i.test(requestId)
  ) {
    return json({ success: false, error: "Invalid request ID." }, 400);
  }

  const token = env.ACCESSCHECK_GITHUB_TOKEN;

  if (!token) {
    return json({
      success: false,
      error: "ACCESSCHECK_GITHUB_TOKEN is missing from this Worker deployment."
    }, 500);
  }

  const response = await githubRequest(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`,
    token,
    {
      method: "POST",
      body: JSON.stringify({
        ref: "main",
        inputs: {
          target_url: targetUrl,
          request_id: requestId
        }
      })
    }
  );

  if (!response.ok) {
    const detail = await response.text();

    return json({
      success: false,
      error: "GitHub could not start the scan.",
      detail: detail.slice(0, 500)
    }, response.status);
  }

  return json({
    success: true,
    request_id: requestId,
    status: "queued",
    message: "Accessibility scan queued successfully."
  }, 202);
}

async function checkStatus(request, env) {
  const requestId = new URL(request.url).searchParams.get("request_id");

  if (!requestId || !/^[a-f0-9-]{36}$/i.test(requestId)) {
    return json({ success: false, error: "Invalid request ID." }, 400);
  }

  const token = env.ACCESSCHECK_GITHUB_TOKEN;

  if (!token) {
    return json({
      success: false,
      error: "ACCESSCHECK_GITHUB_TOKEN is missing from this Worker deployment."
    }, 500);
  }

  const runsResponse = await githubRequest(
    `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/runs?event=workflow_dispatch&branch=main&per_page=20`,
    token
  );

  if (!runsResponse.ok) {
    return json({
      success: false,
      error: "Could not check scan status."
    }, 502);
  }

  const runsData = await runsResponse.json();

  const run = runsData.workflow_runs.find(item =>
    item.display_title === `AccessCheck scan ${requestId}`
  );

  if (!run) {
    return json({
      success: true,
      status: "queued",
      message: "Waiting for GitHub Actions to start."
    });
  }

  if (run.status !== "completed") {
    return json({
      success: true,
      status: "running",
      message: "Your accessibility scan is running."
    });
  }

  const reportUrl =
    `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/reports/report-${run.id}.json`;

  const reportResponse = await fetch(reportUrl, {
    headers: { "Cache-Control": "no-cache" }
  });

  if (!reportResponse.ok) {
    return json({
      success: true,
      status: "processing",
      message: "Scan finished. Waiting for the report."
    });
  }

  const report = await reportResponse.json();

  return json({
    success: true,
    status: "completed",
    conclusion: run.conclusion,
    report
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/api/diagnostic" && request.method === "GET") {
        return json({
          success: true,
          worker: "accesscheck-web",
          newSecretAvailable: Boolean(env.ACCESSCHECK_GITHUB_TOKEN),
          oldSecretAvailable: Boolean(env.GITHUB_TOKEN)
        });
      }

      if (url.pathname === "/api/scan" && request.method === "POST") {
        return await startScan(request, env);
      }

      if (url.pathname === "/api/status" && request.method === "GET") {
        return await checkStatus(request, env);
      }

      if (url.pathname.startsWith("/api/")) {
        return json({
          success: false,
          error: "API endpoint not found."
        }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (error) {
      return json({
        success: false,
        error: error.message || "An unexpected error occurred."
      }, 500);
    }
  }
};

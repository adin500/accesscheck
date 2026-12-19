
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/scan") {
      if (request.method !== "POST") {
        return Response.json({ error: "Use POST." }, { status: 405 });
      }

      try {
        const body = await request.json();
        const target = new URL(body.url);

        if (!["http:", "https:"].includes(target.protocol)) {
          throw new Error("Only HTTP and HTTPS URLs are supported.");
        }

        if (
          target.hostname === "localhost" ||
          target.hostname.endsWith(".localhost") ||
          target.hostname.endsWith(".local") ||
          !target.hostname.includes(".")
        ) {
          throw new Error("This hostname is not allowed.");
        }

        const response = await fetch(target, {
          headers: {
            "User-Agent": "AccessCheck/1.0 Accessibility Audit"
          },
          redirect: "follow"
        });

        if (!response.ok) {
          throw new Error(`Website returned HTTP ${response.status}.`);
        }

        const contentType = response.headers.get("content-type") || "";

        if (!contentType.includes("text/html")) {
          throw new Error("The URL did not return an HTML page.");
        }

        const issues = [];
        const labelIds = new Set();
        const controls = [];
        let pageLanguage = false;

        const addIssue = (type, message, element) => {
          issues.push({ type, message, element });
        };

        const transformed = new HTMLRewriter()
          .on("html", {
            element(element) {
              pageLanguage = !!element.getAttribute("lang");
            }
          })
          .on("img", {
            element(element) {
              if (element.getAttribute("alt") === null) {
                addIssue(
                  "error",
                  "Image is missing an alt attribute.",
                  "img"
                );
              }
            }
          })
          .on("label", {
            element(element) {
              const id = element.getAttribute("for");
              if (id) labelIds.add(id);
            }
          })
          .on("input, select, textarea", {
            element(element) {
              const type = (element.getAttribute("type") || "").toLowerCase();

              if (type === "hidden" || type === "submit" || type === "button") {
                return;
              }

              controls.push({
                id: element.getAttribute("id"),
                ariaLabel: element.getAttribute("aria-label"),
                ariaLabelledby: element.getAttribute("aria-labelledby"),
                tag: element.tagName
              });
            }
          })
          .transform(response);

        await transformed.text();

        if (!pageLanguage) {
          addIssue(
            "error",
            "The HTML page is missing a language declaration.",
            "html"
          );
        }

        for (const control of controls) {
          if (
            !control.ariaLabel &&
            !control.ariaLabelledby &&
            (!control.id || !labelIds.has(control.id))
          ) {
            addIssue(
              "error",
              "Form control may be missing an accessible label.",
              control.tag
            );
          }
        }

        const errors = issues.filter(i => i.type === "error").length;

        return Response.json({
          success: true,
          scannedUrl: target.href,
          summary: {
            totalIssues: issues.length,
            errors
          },
          issues,
          note: "Initial automated checks only. This is not a complete WCAG audit."
        });

      } catch (error) {
        return Response.json({
          success: false,
          error: error.message || "Unable to scan this website."
        }, { status: 400 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};

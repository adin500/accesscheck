
# AccessCheck

**Find accessibility issues. Understand them. Make the web more accessible.**

AccessCheck is an open-source website accessibility auditing tool that helps developers identify potential accessibility problems and understand how to fix them.

It runs automated browser-based checks and presents findings with affected elements, issue details, and practical remediation guidance.

## Overview

Web accessibility helps ensure that people with different abilities can use websites effectively. AccessCheck aims to make identifying common accessibility problems easier for developers.

## Features

- **Automated accessibility scanning** — Runs browser-based audits using Playwright and axe-core.
- **WCAG checks** — Tests selected WCAG 2.0, 2.1 and 2.2 A/AA rules, along with axe-core best-practice checks.
- **Issue classification** — Displays detected violations by impact level.
- **Affected element details** — Shows selectors and relevant failure information.
- **Contrast guidance** — Provides colour contrast analysis and suggested corrections where supported.
- **Grouped recommendations** — Organises repeated fixes to make reports easier to understand.
- **Browser-based interface** — Submit a website URL and review its scan results.
- **Security-conscious scanning** — Validates target URLs, blocks private or restricted IP addresses, and restricts browser requests to the original website origin.

## How It Works

1. Submit a public website URL.
2. AccessCheck validates the target.
3. A browser-based scan loads the website.
4. axe-core analyses the page against selected accessibility rules.
5. The scan produces a structured report.
6. AccessCheck displays detected issues and available remediation guidance.

## Technology

- JavaScript
- HTML and CSS
- Playwright
- axe-core
- Cloudflare Workers
- GitHub Actions
- Node.js

## Installation and Usage

### Requirements

- Node.js 22 or later
- npm
- Playwright-supported Chromium browser

### Clone the repository

```bash
git clone https://github.com/adin500/accesscheck.git
cd accesscheck
```

### Install dependencies

```bash
npm install
npx playwright install chromium
```

### Run security tests

```bash
npm test
```

### Run an accessibility scan

Linux/macOS:

```bash
TARGET_URL=https://example.com npm run scan
```

Windows PowerShell:

```powershell
$env:TARGET_URL="https://example.com"
npm run scan
```

The generated accessibility report is saved as `report.json`.

### Use the online scanner

Visit the AccessCheck website and enter a publicly accessible website URL to start an accessibility scan.

## Accessibility Testing Limitations

AccessCheck performs automated accessibility testing. Automated tools cannot identify every accessibility barrier.

A successful scan does **not** guarantee that a website is fully accessible or WCAG-compliant.

For a more complete assessment, combine automated results with:

- Keyboard-only navigation testing
- Screen reader testing
- Manual WCAG review
- Testing with people with disabilities

## Security

AccessCheck includes URL validation and network request restrictions to reduce the risk of scanning private network resources.

These protections are not a guarantee against every network-level attack. Security limitations and potential vulnerabilities should be reported responsibly.

Please do not submit private credentials, API tokens or sensitive information in issues or pull requests.

If you discover a security vulnerability, report it responsibly to the repository maintainer rather than publishing sensitive exploit details.

## Project Structure

```text
accesscheck/
├── .github/
│   └── workflows/
│       └── accessibility-scan.yml
├── reports/
├── tests/
│   └── url-validation.test.mjs
├── index.html
├── scanner.mjs
├── url-validation.mjs
├── worker.js
├── wrangler.jsonc
├── package.json
├── LICENSE
└── README.md
```

## Contributing

Contributions, suggestions, bug reports and improvements are welcome.

1. Fork the repository.
2. Create a branch for your changes.
3. Make your changes and test them.
4. Submit a pull request with a clear description.

For bugs or feature requests, please use the GitHub Issues section.

## Licence

AccessCheck is distributed under the MIT License. See [LICENSE](LICENSE) for details.

## Maintainer

Created and maintained by [Adhin Mohammed](https://github.com/adin500).

---

**AccessCheck — Making the web more accessible, one scan at a time.**

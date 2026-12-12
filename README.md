# Verity: Domain Trust & Fact Checker

Verity is a Chrome extension (Manifest V3) that tells you how trustworthy a website is while you browse, and lets you fact-check any sentence you select on a page.

- **Automatic:** when you open a page, Verity gives the site a trust score from 0 to 100 and shows it in a small badge on the page.
- **On demand:** select some text, press **Ctrl+Shift+V** (Mac: **Cmd+Shift+V**) or right-click and choose **Verify with Verity**. A popup shows whether the claim is verified, questionable or false, and who checked it.

Official website: https://verityextension.netlify.app/

---

## Table of contents

1. [Run the extension from scratch](#1-run-the-extension-from-scratch)
2. [Get the API keys](#2-get-the-api-keys)
3. [What Verity does (the idea)](#3-what-verity-does-the-idea)
4. [How it works, step by step](#4-how-it-works-step-by-step)
5. [The APIs Verity uses](#5-the-apis-verity-uses)
6. [Core logic in detail](#6-core-logic-in-detail)
7. [Tools and technologies (and why)](#7-tools-and-technologies-and-why)
8. [Project structure](#8-project-structure)
9. [Optional: backend server](#9-optional-backend-server)
10. [Optional: website (frontend)](#10-optional-website-frontend)
11. [Running the tests](#11-running-the-tests)
12. [Troubleshooting](#12-troubleshooting)
13. [Privacy and security](#13-privacy-and-security)
14. [Known limitations](#14-known-limitations)

---

## 1. Run the extension from scratch

You only need **Google Chrome** (or another Chromium browser: Edge, Brave, Opera, Arc). You do **not** need Node.js, npm or a server to use the extension: it is plain JavaScript that Chrome loads directly.

### Step 1: Download the code

Pick one:

- **With Git:**
  ```bash
  git clone https://github.com/HulumyluU/Verity.git
  ```
- **Without Git:** on the [GitHub page](https://github.com/HulumyluU/Verity) click the green **Code** button, then **Download ZIP**, and unzip it anywhere (for example your Desktop).
- **From the website:** click **Download** on https://verityextension.netlify.app/ and unzip `verity-extension.zip`.

Inside you will find a folder called **`extension`**. That folder is the extension. (If you used the website ZIP, the folder is called `verity-extension`.)

### Step 2: Load it into Chrome

1. Open Chrome and type `chrome://extensions` in the address bar, then press Enter.
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** (top-left).
4. Select the **`extension`** folder (the one that contains `manifest.json`), and click **Select**.
5. "Verity - Domain Trust & Fact Checker" now appears in the list.
6. Click the puzzle-piece icon in Chrome's toolbar and click the pin next to **Verity**, so its shield icon stays visible.

### Step 3: Add your API keys

The extension works without keys (it then uses only its built-in list of domains), but the AI analysis and fact-checking need keys.

1. Click the Verity icon in the toolbar, then **Settings** (or right-click the icon and choose **Options**).
2. Paste your **Claude API key** into "Claude API Key (AI Trust Analysis)". See [section 2](#2-get-the-api-keys).
3. Click **Test Claude Key**. You should see `✓ Claude key works`. If not, the message tells you exactly what is wrong.
4. Optionally paste a **Google Fact Check API key**.
5. Click **Save Settings** at the bottom.

### Step 4: Try it

1. Open any website, for example `https://www.bbc.com`. After a moment a **Verity badge** slides in at the corner of the page with a score out of 100, and the toolbar icon shows the number.
2. Select a sentence on a page (at least 10 characters), for example "The Great Wall of China is visible from space", then press **Ctrl+Shift+V** or right-click and choose **Verify with Verity**.
3. Click the toolbar icon to see the score for the current tab, or **Rescan Domain** to check again.

> Pages that were already open before you installed the extension need a refresh (F5) before Verity runs on them. Chrome does not allow extensions on `chrome://` pages or the Chrome Web Store.

### Updating after code changes

After pulling new code (or editing files), go to `chrome://extensions` and click the circular **reload** arrow on the Verity card, then refresh the pages you are testing.

---

## 2. Get the API keys

| Key | Needed for | Required? | Where to get it |
| --- | --- | --- | --- |
| Claude API key | AI trust score for every page, and AI fallback when no fact-check exists | Recommended | [Claude Console](https://console.anthropic.com/settings/keys) |
| Google Fact Check API key | Looking up claims in published fact-checks (Snopes, PolitiFact, Reuters, ...) | Optional | [Google Cloud Console](https://console.cloud.google.com/apis/library/factchecktools.googleapis.com) |

### Claude API key

1. Sign in at https://console.anthropic.com and add credits under **Billing** (the API is paid per use; Verity uses the cheapest model, Claude Haiku).
2. Go to **API keys** and click **Create key**. Choose a long expiry (or none).
3. **Copy the secret immediately.** It starts with `sk-ant-` and is about 100 characters long. The Console only shows it once.
   - Do not copy the key **ID** (it looks like `apikey_01...`). That is only a label and will be rejected.
4. Paste it into Verity's Settings and click **Test Claude Key**.

### Google Fact Check API key

1. Open https://console.cloud.google.com, create (or pick) a project.
2. Go to **APIs & Services → Library**, search for **Fact Check Tools API**, click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → API key** and copy it.
4. Paste it into "Google Fact Check API Key" in Verity's Settings and save.

---

## 3. What Verity does (the idea)

The web is full of pages that look credible but are not. Verity answers two questions for you, automatically and in real time:

1. **Can I trust this website?** Verity scores the site (0 to 100) using:
   - a hand-picked list of well-known trusted and untrusted domains,
   - whether the connection is secure (HTTPS),
   - an AI reading of the page itself (Claude), when a key is set,
   - the result of fact-checking claims found on the page.
2. **Is this specific statement true?** Verity checks a sentence against professional fact-checkers (Google Fact Check Tools). If none of them has covered it, it asks Claude for an estimate.

Score meaning (used everywhere: badge, toolbar icon, popup):

| Score | Label | Colour |
| --- | --- | --- |
| 80 to 100 | Highly Trusted | Green |
| 65 to 79 | Generally Trusted | Yellow |
| 50 to 64 | Use Caution | Yellow |
| 30 to 49 | Low Trust | Red |
| 0 to 29 | High Risk | Red |

---

## 4. How it works, step by step

### The pieces of a Chrome extension

A Manifest V3 extension is made of several parts that run in different places and talk to each other with messages:

| Part | File(s) | Where it runs | What it does in Verity |
| --- | --- | --- | --- |
| Manifest | `extension/manifest.json` | Read by Chrome | Declares permissions, scripts, popup, settings page and the Ctrl+Shift+V shortcut |
| Content scripts | `extension/content/content.js` + `extension/utils/*.js` | Inside every web page you open | Read the page, compute the score, draw the badge, notification and verify popup |
| Background service worker | `extension/background.js` + `extension/utils/claudeClient.js` | Hidden, in the extension itself | Calls the Claude API, handles the right-click menu and keyboard shortcut, sets the number on the toolbar icon |
| Popup | `extension/popup/*` | The small window when you click the toolbar icon | Shows the current tab's score, Rescan, Settings, How It Works |
| Options page | `extension/options/*` | Full settings tab | Stores API keys and preferences, tests the Claude key |
| Storage | `chrome.storage.sync` / `chrome.storage.local` | Chrome's built-in storage | `sync`: settings and keys. `local`: latest score and visit history |

```mermaid
flowchart LR
  Page[Web page] -->|reads visible text| CS[Content scripts]
  CS -->|draws badge, notification, verify popup| Page
  CS -->|"analyzeTrustWithClaude / verifyClaimWithClaude"| BG[Background service worker]
  BG -->|HTTPS| Claude[(Claude API)]
  CS -->|HTTPS| Google[(Google Fact Check API)]
  CS -->|"updateBadge"| BG
  BG -->|number + colour| Icon[Toolbar icon]
  CS -->|currentDomain, visitHistory| Store[(chrome.storage)]
  Popup[Toolbar popup] -->|getDomainScore / rescanDomain| CS
  Popup --> Store
  Options[Settings page] -->|keys + settings| Store
  Options -->|testClaudeKey| BG
```

### Flow A: what happens when you open a page

1. **Chrome injects the content scripts.** `manifest.json` lists them under `content_scripts` with `"matches": ["<all_urls>"]` and `"run_at": "document_idle"`, so once a page has finished loading Chrome runs, in this order: `claudeJsonParse.js`, `apiConfig.js`, `domainScoring.js`, `claimExtractor.js`, `content.js`. They share one scope, so `content.js` can call functions defined in the others.
2. **`init()` starts** (`content.js`). It takes the page address from `window.location.href`.
3. **Base score** (`analyzeDomain()` in `domainScoring.js`):
   - removes `www.` from the host name (`extractDomain`),
   - looks it up in `TRUSTED_DOMAINS` / `UNTRUSTED_DOMAINS` (unknown sites get 50),
   - adds 2 points for HTTPS, removes 5 for plain HTTP,
   - sets colour and status from the thresholds above.
4. **First display.** `publishCurrentScore()` immediately shows the base score so the user never waits on a spinner: it draws the badge, sets the toolbar number, saves the score to `chrome.storage.local` and shows a short notification (details in [Flow D](#flow-d-how-results-are-shown-to-you)).
5. **Reading the page (how Verity "sees" your screen).** Verity does not take screenshots and cannot see other tabs or apps. It reads the **text of the current page from the DOM** (the page's HTML structure that Chrome has already rendered):
   - `getMainContent()` looks for the main article area, trying `main`, `article`, `[role="main"]`, `.main-content`, `.content`, `#content`, `.post-content`, `.article-content`, then falls back to `<body>`. This skips menus, sidebars and footers when the site marks them up properly.
   - `getPageTextExcludingVerity()` reads that element's `innerText`. `innerText` returns only text that is actually **visible** (hidden elements are ignored) with line breaks as displayed. Verity's own badge and popups are temporarily hidden while reading, so it never fact-checks itself.
   - For the AI, whitespace is collapsed and the text is cut to the first **6,000 characters** (`getPageTextForTrustAnalysis()`), to keep cost and latency low. If the main area is empty, the whole body is used.
6. **AI trust analysis.** `content.js` sends `{ action: 'analyzeTrustWithClaude', payload: { url, domain, pageText } }` to the background worker. The worker reads the Claude key from `chrome.storage.sync`, calls Claude (see [5.1](#51-anthropic-claude-messages-api)) and returns `{ score, category, reason, confidence, ... }`. If an answer arrives within **15 seconds**, it replaces the base score and the display is refreshed. If there is no key, an error, or a timeout, the base score is kept and the reason is logged in the page's DevTools console.
7. **Automatic claim check** (`checkPageClaims()`):
   - `extractClaimsFromPage()` splits the visible text into sentences and keeps those of 20 to 300 characters that look like factual claims (percentages, "5 times", "study/research shows", "scientists/experts/doctors", "causes/prevents/cures", quotes). It keeps the first **3**.
   - Each one goes through `verifyClaim()` (Flow B, step 3). Verity stops at the **first** claim that gets a real verdict, to limit API calls.
   - `adjustScoreBasedOnClaims()` then changes the score: **verified +5**, **questionable −10**, **false −20** (and the site is marked red/untrusted).
8. **Final display and history.** The score is published again, and `saveToHistory()` adds `{ domain, score, category, reason, url, visitedAt }` to `visitHistory` in `chrome.storage.local` (at most one entry per domain per hour, 100 entries max).

### Flow B: verifying text you selected

1. **You trigger it** by:
   - right-click → **Verify with Verity** (a context menu created in `background.js` on install), or
   - **Ctrl+Shift+V** / **Cmd+Shift+V** (the `verify-selection` command in `manifest.json`).
2. **`background.js` forwards it** to the page with `chrome.tabs.sendMessage(tab.id, { action: 'verifySelection', text })`.
3. **`verifySelectedText()` in `content.js`** takes the text (or `window.getSelection()` for the shortcut), rejects anything under 10 characters, cuts it to 500, and opens the popup in a "Verifying Claim..." loading state.
4. **`verifyClaim()` in `apiConfig.js`** decides the verdict:
   1. **Google Fact Check API** (if a key is set). If published fact-checks exist, the first one is used. Its text rating ("False", "Mostly true", "Pants on fire", ...) is mapped to Verity's ratings:

      | Rating text contains | Verity rating | Confidence |
      | --- | --- | --- |
      | true, correct, accurate | verified (green) | 85 |
      | false, incorrect, debunked, pants on fire | false (red) | 90 |
      | misleading, partly, mixed, unproven | questionable (yellow) | 70 |
      | anything else | questionable (yellow) | 50 |

   2. **Claude fallback** (if no fact-check was found). The page sends `{ action: 'verifyClaimWithClaude', claimText }` to the background worker, which asks Claude to rate the claim as `verified`, `questionable` or `false` with a confidence from 0 to 100.
   3. **Unknown.** If both are unavailable, the result is "No Fact-Checks Found", and if Claude failed, the reason is shown (for example "Claude API key is invalid, revoked, or expired").
5. **The popup is replaced with the result** (see Flow D).

### Flow C: the toolbar popup and the settings page

- **Popup** (`popup/popup.js`): when opened, it asks the current tab for its live score (`{ action: 'getDomainScore' }`). If the page does not answer (for example a `chrome://` page), it falls back to the last score saved in `chrome.storage.local`, but only if it is for the same site. It shows the score circle, label, category and reason.
  - **Rescan Domain** sends `{ action: 'rescanDomain' }`, which re-runs `init()` on the page.
  - **Settings** opens the options page.
  - **How It Works** opens the official website.
- **Settings** (`options/options.js`): loads and saves everything in `chrome.storage.sync`.
  - **Test Claude Key** sends the key currently typed in the box (saved or not) to the background worker (`{ action: 'testClaudeKey', apiKey }`), which makes a tiny Claude request ("Reply with OK.", 5 tokens max) and reports success or the exact error.
  - **Test Connection** checks the *optional* backend server (`GET <API Endpoint>/api/health`). It shows "Connection failed" when that server is not running, which is normal: the extension does not need it.
  - **Clear Cache** empties `chrome.storage.local` (last score and visit history).
  - **Reset to Defaults** empties `chrome.storage.sync`, which also **deletes your saved API keys**.

### Flow D: how results are shown to you

Everything Verity draws on a page is plain HTML added to the page by `content.js` and styled by `content/content.css`. All its elements use class names starting with `verity-` so they never clash with the site, and so Verity can ignore them when reading the page.

| What you see | Created by | Content | When it appears / disappears |
| --- | --- | --- | --- |
| **Trust badge** (card in the corner) | `showTrustBadge()` | Score circle (green/yellow/red), domain, label ("Highly Trusted"...), category, reason, HTTPS status, "API Verified" if AI or a fact-check was used, and the checked claim with its verdict and source, if any | Slides in about 0.5 s after the score is ready; hides after 12 s (20 s if a claim was checked); **×** closes it |
| **Notification** (short toast) | `showNotification()` | One line, e.g. "✓ Trusted source - bbc.com", "⚠ Exercise caution", "⚠️ WARNING: False claim detected" | Visible for 5 s |
| **Toolbar icon number** | `updateExtensionBadge()` → background `chrome.action.setBadgeText` | The score, on a green (≥80), amber (≥50) or red background, per tab | Stays while you're on the page |
| **Verify popup** (modal in the middle) | `showVerificationModal()` | Loading spinner, then: rating (✓ Verified / ⚠ Questionable / ✕ False / ? Unknown), confidence bar, the claim, who made it, the verdict, review date, and links to the fact-check articles. If nothing is found: "No Fact-Checks Found", plus the AI error if there was one | Closes with **×**, clicking outside, or Esc |
| **Quick messages** | `showQuickNotification()` | "Please select some text to verify", "Selected text is too short", "Text truncated to 500 characters" | A few seconds |
| **Toolbar popup** | `popup/popup.js` | Score for the current tab, category, reason, buttons | While open |

The website's **History** page can also show your visit history: it posts a `VERITY_HISTORY_REQUEST` message on the page, and `content.js` answers with the stored `visitHistory`. It only answers requests coming from the same page (same origin) and never starts a scan.

---

## 5. The APIs Verity uses

### 5.1 Anthropic Claude Messages API

- **Used for:** the AI trust score of every page, and the fallback verdict for selected claims.
- **Endpoint:** `POST https://api.anthropic.com/v1/messages`
- **Model:** `claude-haiku-4-5` (fast and inexpensive, good enough for short JSON answers).
- **Where:** only in the background worker (`extension/utils/claudeClient.js`), never directly from web pages. This keeps the key out of the pages you visit and puts all error handling in one place.
- **Headers:**
  - `x-api-key: <your key>`
  - `anthropic-version: 2023-06-01`
  - `anthropic-dangerous-direct-browser-access: true` (required by Anthropic for calls made from a browser instead of a server)
- **Settings:** `temperature: 0` (same input gives the same answer), `max_tokens` 256 for claims, 350 for trust analysis.
- **Trust prompt** (`buildTrustPrompt`): "You are a web trust analyst..." plus the URL, domain and up to 6,000 characters of page text. Claude must reply with JSON only:
  ```json
  { "score": 72, "category": "news", "reason": "Established outlet, cites sources", "confidence": 80 }
  ```
- **Claim prompt** (`buildClaimPrompt`): "You are a careful fact-checking assistant..." Claude must reply with:
  ```json
  { "rating": "verified|questionable|false", "confidence": 0-100, "explanation": "short explanation" }
  ```
- **Parsing:** Claude sometimes wraps JSON in ```` ```json ```` fences or adds a sentence before it. `parseClaudeJsonObject()` (`utils/claudeJsonParse.js`) strips fences and, if needed, scans for the first complete `{...}` object. Numbers are clamped to 0 to 100 and unknown ratings become `questionable`.
- **Errors** are turned into readable messages (`describeClaudeError`): 401 invalid/expired key, 403 no permission, 404 model/endpoint not found, 429 rate limit, 529 overloaded, 5xx server error, plus Anthropic's own message (for example a low credit balance).

### 5.2 Google Fact Check Tools API

- **Used for:** finding published fact-checks of a claim (from organisations such as PolitiFact, Snopes, Full Fact, AFP, Reuters).
- **Endpoint:** `GET https://factchecktools.googleapis.com/v1alpha1/claims:search?query=<claim>&key=<key>&languageCode=en&maxResults=5`
- **Where:** `extension/utils/apiConfig.js` (`searchFactChecks`), called from the content script.
- **Response used:** `claims[0].text`, `claimant`, and `claimReview[0]` (`publisher.name`, `url`, `title`, `textualRating`, `reviewDate`).
- **Free** with a Google Cloud API key.

### 5.3 Chrome extension APIs

| API | Used for |
| --- | --- |
| `chrome.storage.sync` | Settings and API keys (synced with your Chrome profile) |
| `chrome.storage.local` | Current score (`currentDomain`), last claim results, `visitHistory` |
| `chrome.runtime.sendMessage` / `onMessage` | Messages between page, background, popup and settings |
| `chrome.tabs.sendMessage` / `query` / `create` | Popup ↔ page messages, opening the website |
| `chrome.contextMenus` | The "Verify with Verity" right-click item |
| `chrome.commands` | The Ctrl+Shift+V shortcut |
| `chrome.action.setBadgeText` / `setBadgeBackgroundColor` | Score number on the toolbar icon |
| `chrome.runtime.openOptionsPage` | Settings button |

Permissions in `manifest.json` and why: `storage` (save settings/history), `activeTab` and `scripting` (work with the current tab), `contextMenus` (right-click item), and host permission `<all_urls>` (run on every site and call the Claude and Google APIs).

### 5.4 Verity backend API (optional)

See [section 9](#9-optional-backend-server). Endpoints: `GET /api/health` and `POST /api/verify-claim`.

---

## 6. Core logic in detail

### Message actions

| Action | Sent by → to | Data | Answer |
| --- | --- | --- | --- |
| `analyzeTrustWithClaude` | content → background | `{ url, domain, pageText }` | `{ ok, result: { score, category, reason, confidence, color, status, ... } }` or `{ ok: false, error, status, type }` |
| `verifyClaimWithClaude` | content → background | `claimText` | `{ ok, result: { verified, rating, color, confidence, reason, ... } }` |
| `testClaudeKey` | settings → background | `apiKey` (optional; saved key otherwise) | `{ ok: true }` or `{ ok: false, error }` |
| `updateBadge` | content → background | `{ text, color }` | none |
| `verifySelection` | background → content | `{ text }` (from right-click) | `{ status: 'verifying' }` |
| `getDomainScore` | popup → content | none | `{ score }` |
| `rescanDomain` | popup → content | none | `{ status: 'rescanning' }` |

### Score pipeline

```text
base  = known-domain score  (or 50 if unknown)
base += 2 if HTTPS else -5
score = Claude trust score  (if key set and answered within 15 s)  else base
score += +5 verified claim | -10 questionable | -20 false   (first checked claim only)
colour/status: >=80 green "trusted", >=50 yellow "neutral", <50 red "untrusted"
```

### Stored data

| Key | Storage | Content |
| --- | --- | --- |
| `claudeApiKey`, `factCheckApiKey` | sync | Your API keys |
| `apiEndpoint`, `autoVerify`, `verificationDelay`, `darkPatternDetection`, `domainTrustScore`, `ecommerceCheck`, `highlightStyle`, `showNotifications`, `collectStats` | sync | Settings page values |
| `currentDomain`, `claimResults` | local | Last published score and claim verdicts |
| `visitHistory` | local | Up to 100 recent visits |

---

## 7. Tools and technologies (and why)

| Tool | Where | Why |
| --- | --- | --- |
| **Plain JavaScript, HTML, CSS** | `extension/` | No build step: Chrome loads the folder as-is, so anyone can run it by clicking "Load unpacked". |
| **Chrome Manifest V3** | `extension/manifest.json` | Current, required extension format for Chrome. It uses a background *service worker* instead of a permanent background page. |
| **Anthropic Claude (Haiku 4.5)** | `utils/claudeClient.js` | Reads a page or a claim and returns a structured judgement. Haiku is the fastest and cheapest Claude model, which matters because it runs on every page visit. |
| **Google Fact Check Tools API** | `utils/apiConfig.js` | Real verdicts from professional fact-checkers, with links, which are more reliable than an AI estimate. Free. |
| **Node.js + Express** | `backend/` | Small optional server that does the same claim check with keys kept on a server. |
| **React 18 + Create React App** | `frontend/` | The marketing website (Home, Product, How It Works, Resources, History) and the extension ZIP download. |
| **lucide-react** | `frontend/` | Icons on the website. |
| **archiver** | `frontend/scripts/package-extension.cjs` | Zips the `extension/` folder into `frontend/public/verity-extension.zip` for the website's Download button. |
| **Netlify** | hosting | Hosts the website at https://verityextension.netlify.app/. |
| **Vitest + jsdom + supertest** | `tests/` | Unit tests: Vitest runs them, jsdom gives a fake browser page for extension code, supertest calls the Express routes without starting a server. |

---

## 8. Project structure

```text
Verity/
├── extension/                  The Chrome extension (load this folder in Chrome)
│   ├── manifest.json           Permissions, scripts, popup, settings, shortcut
│   ├── background.js           Service worker: Claude calls, context menu, shortcut, toolbar badge
│   ├── content/
│   │   ├── content.js          Runs in each page: scoring flow, badge, notification, verify popup, history
│   │   └── content.css         Styles for everything Verity draws on pages
│   ├── utils/
│   │   ├── domainScoring.js    Known-domain list, HTTPS check, score thresholds
│   │   ├── claimExtractor.js   Finds the main content, reads visible text, picks claim-like sentences
│   │   ├── apiConfig.js        verifyClaim(): Google Fact Check, then Claude fallback
│   │   ├── claudeClient.js     Claude API client, prompts, error messages (background only)
│   │   ├── claudeJsonParse.js  Extracts JSON from Claude's reply
│   │   ├── nlp.js              Older claim heuristics (tested, not loaded by the extension)
│   │   ├── darkPatterns.js     Dark-pattern detection prototype (not loaded yet)
│   │   └── api.js              Older backend client (not loaded)
│   ├── popup/                  Toolbar popup (HTML/CSS/JS)
│   ├── options/                Settings page (HTML/CSS/JS)
│   └── icons/                  16/48/128 px icons
├── backend/                    Optional Express server
│   ├── app.js                  Routes: /api/health, /api/verify-claim
│   ├── startServer.js          Starts the server (port 5000)
│   └── claudeJsonParse.js      Same JSON parser for the server
├── frontend/                   React website
│   ├── src/pages/              Home, Product, HowItWorksPage, Resources, History
│   ├── src/components/         Navigation, Button, home page sections
│   └── scripts/package-extension.cjs  Builds the downloadable extension ZIP
├── tests/                      Vitest tests for backend and extension utilities
├── server.js                   Older single-file version of the backend
├── package.json                Root scripts: start (backend), test
└── vitest.config.js            Test configuration
```

---

## 9. Optional: backend server

The extension does **not** need this server. It exists so claims can be checked with API keys stored on a server instead of in the browser. The settings page's **API Endpoint** and **Test Connection** refer to it.

Requirements: [Node.js](https://nodejs.org) 20 or newer (includes npm).

```bash
cd Verity
npm install

# macOS / Linux
GOOGLE_FACT_CHECK_API_KEY=your-google-key CLAUDE_API_KEY=your-claude-key npm start

# Windows (PowerShell)
$env:GOOGLE_FACT_CHECK_API_KEY="your-google-key"; $env:CLAUDE_API_KEY="your-claude-key"; npm start
```

You should see `Verity backend listening on http://localhost:5000`. Both keys are optional. `PORT` changes the port.

| Method | Path | Body | Answer |
| --- | --- | --- | --- |
| GET | `/api/health` | none | `{ "status": "ok" }` |
| POST | `/api/verify-claim` | `{ "claim": "text" }` | Same result shape as the extension: `{ verified, rating, color, confidence, reason, claim, claimant, sources, reviewDate }`; 400 if `claim` is missing |

```bash
curl -X POST http://localhost:5000/api/verify-claim \
  -H "Content-Type: application/json" \
  -d '{"claim": "The Great Wall of China is visible from space"}'
```

---

## 10. Optional: website (frontend)

```bash
cd Verity/frontend
npm install
npm start          # opens http://localhost:3000
npm run build      # production build in frontend/build
```

`npm start` and `npm run build` first run `package-extension`, which zips `extension/` into `frontend/public/verity-extension.zip` for the Download buttons.

---

## 11. Running the tests

```bash
cd Verity
npm install
npm test                 # backend + extension unit tests (Vitest)
npm run test:frontend    # React tests (needs `npm install` in frontend/ first)
```

---

## 12. Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| No badge appears | Refresh the page after installing/reloading the extension. Verity can't run on `chrome://` pages, the Web Store, or PDF viewer pages. |
| Score is always the basic one (e.g. 52 for unknown sites) | Claude is not being used. Open Settings → **Test Claude Key** to see why. Also open DevTools (F12) → Console on the page and look for `Verity:` messages. |
| "Claude API key is invalid, revoked, or expired" | You pasted the key ID (`apikey_01...`) instead of the secret (`sk-ant-...`), or the key expired. Create a new key and copy the secret. |
| "credit balance is too low" | Add credits in the Claude Console under Billing. |
| "Claude rate limit reached" | Too many requests in a short time; wait a minute. |
| Test Connection says "Connection failed" | Normal unless you run the optional backend ([section 9](#9-optional-backend-server)). It does not affect the extension. |
| Verify popup says "No Fact-Checks Found" | No published fact-check matched and Claude is not set up (or failed; the popup shows why). Add a Google Fact Check key and/or a Claude key. |
| Ctrl+Shift+V does nothing | Another extension may use the same shortcut. Change it at `chrome://extensions/shortcuts`, or use right-click → Verify with Verity. |
| Changes to the code don't show up | Click reload on the Verity card in `chrome://extensions`, then refresh the page. |

---

## 13. Privacy and security

- API keys are stored only in your browser (`chrome.storage.sync`) and sent only to Anthropic and Google.
- Claude requests are made from the background worker, not from inside the web pages you visit.
- Each time you open a page with a Claude key set, up to 6,000 characters of that page's visible text, its URL and its domain are sent to Anthropic. Selected claims are sent to Google and/or Anthropic. Avoid enabling the Claude key while browsing private pages (banking, email, internal tools) if that is a concern.
- Visit history stays in `chrome.storage.local` on your computer.

---

## 14. Known limitations

- Some Settings switches (Automatic Verification, Verification Delay, Dark Pattern Detection, Domain Trust Score, E-commerce Spec Check, Highlight Style, Show Notifications, Collect Anonymous Statistics) are saved but not yet used by the scanning code: scanning always runs on page load.
- Dark-pattern detection (`utils/darkPatterns.js`) and Google Safe Browsing (`checkGoogleSafeBrowsing`) are prototypes and not active.
- Claim detection uses simple keyword rules, so it can miss claims or pick up non-claims.
- AI scores are estimates, not facts. Use them as a hint, not a final verdict.

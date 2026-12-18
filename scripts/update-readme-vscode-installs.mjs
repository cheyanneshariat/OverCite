import fs from "node:fs/promises";

const README_PATH = new URL("../README.md", import.meta.url);
const MARKETPLACE_EXTENSION = "CheyanneShariat.overcite-vscode";
const MARKETPLACE_QUERY_URL =
  "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery?api-version=7.2-preview.1";

async function fetchMarketplaceInstallCount() {
  const response = await fetch(MARKETPLACE_QUERY_URL, {
    method: "POST",
    headers: {
      accept: "application/json;api-version=7.2-preview.1",
      "content-type": "application/json"
    },
    body: JSON.stringify({
      filters: [
        {
          criteria: [
            {
              filterType: 7,
              value: MARKETPLACE_EXTENSION
            }
          ]
        }
      ],
      flags: 914
    })
  });

  if (!response.ok) {
    throw new Error(`VS Marketplace request failed: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const extension = data.results?.[0]?.extensions?.[0];
  const installCount = extension?.statistics?.find(
    (statistic) => statistic.statisticName === "install"
  )?.value;

  if (!Number.isFinite(installCount)) {
    throw new Error(`Could not find install count for ${MARKETPLACE_EXTENSION}`);
  }

  return Math.trunc(installCount);
}

async function fetchChromeUsers() {
  const url = "https://chromewebstore.google.com/detail/overcite/hmjojciemhnfkjnilakhehkgkhkplbdo?hl=en";
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Chrome Web Store returned ${response.status}`);
  const html = await response.text();
  if (!html.includes("<title>OverCite - Chrome Web Store</title>")) {
    throw new Error("Unexpected Chrome Web Store page");
  }
  // Google can put the number and the unit in separate spans.
  const text = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>|&nbsp;|&#160;/gi, " ");
  const match = text.match(/(?:^|\s)(\d{1,3}(?:,\d{3})+|\d+)\s+users?\b/i);
  if (!match) throw new Error("Could not find the Chrome user count");
  return Number(match[1].replaceAll(",", ""));
}

const counters = [
  ["Chrome%20users", "34A853", fetchChromeUsers],
  ["VS%20Code%20installs", "007ACC", fetchMarketplaceInstallCount]
];

const results = await Promise.allSettled(counters.map(([, , getCount]) => getCount()));
const original = await fs.readFile(README_PATH, "utf8");
let readme = original;
for (const [index, [label, color]] of counters.entries()) {
  const result = results[index];
  const count = result.value;
  if (!Number.isSafeInteger(count) || count < 0) {
    console.warn(`::warning::Keeping previous ${decodeURIComponent(label)} count. ${result.reason?.message ?? "Invalid count"}`);
    continue;
  }
  const pattern = new RegExp(`https://img\\.shields\\.io/badge/${label}-\\d+-${color}\\?style=for-the-badge`);
  if (!pattern.test(readme)) throw new Error(`Missing README badge for ${label}`);
  readme = readme.replace(pattern, `https://img.shields.io/badge/${label}-${count}-${color}?style=for-the-badge`);
  console.log(`${decodeURIComponent(label)}: ${count}`);
}
if (readme !== original) await fs.writeFile(README_PATH, readme);

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const ALLOWED_DOMAINS = [
  "imdb.com",
  "youtube.com",
  "youtu.be",
  "netflix.com",
  "primevideo.com",
  "hotstar.com",
  "shemaroome.com",
  "sonyliv.com",
  "sunnxt.com",
  "zee5.com",
  "aha.video",
  "bookmyshow.com",
  "sacnilk.com",
  "bollywoodhungama.com",
  "themoviedb.org",
  "image.tmdb.org",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "nadiadwalagrandson.com",
  "tv.apple.com",
];

function isAllowedUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    return ALLOWED_DOMAINS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

const moviesPath = path.join(rootDir, "data", "movies.json");
const platformsPath = path.join(rootDir, "data", "platforms.json");

const moviesJson = JSON.parse(fs.readFileSync(moviesPath, "utf8"));
const platformsJson = JSON.parse(fs.readFileSync(platformsPath, "utf8"));

const errors = [];
const seenIds = new Set();
const allowedLanguages = new Set(["Hindi", "Gujarati", "South", "Hollywood"]);
const counts = { Hindi: 0, Gujarati: 0, South: 0, Hollywood: 0 };

if (!Array.isArray(moviesJson.movies) || moviesJson.movies.length === 0) {
  errors.push("movies.json must contain a non-empty movies array.");
}

for (const m of moviesJson.movies || []) {
  if (!m.id || !m.title) errors.push(`Movie missing id/title: ${JSON.stringify(m.title)}`);
  if (seenIds.has(m.id)) errors.push(`Duplicate movie id: ${m.id}`);
  seenIds.add(m.id);

  if (!allowedLanguages.has(m.language)) {
    errors.push(`Invalid language for ${m.id}: ${m.language}`);
  } else {
    counts[m.language] += 1;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.releaseDate || "")) {
    errors.push(`Invalid releaseDate format for ${m.id}: ${m.releaseDate}`);
  }

  if (!m.boxOffice || typeof m.boxOffice.indiaNetCr !== "number") {
    errors.push(`Missing numeric boxOffice.indiaNetCr for ${m.id}`);
  }

  if (m.posterUrl && !isAllowedUrl(m.posterUrl)) {
    errors.push(`Disallowed posterUrl domain for ${m.id}: ${m.posterUrl}`);
  }

  for (const p of m.platforms || []) {
    if (!p.name || !p.cost || !p.url) {
      errors.push(`Incomplete platform entry on ${m.id}`);
    } else if (!isAllowedUrl(p.url)) {
      errors.push(`Non-allowlisted URL on ${m.id} (${p.name}): ${p.url}`);
    }
  }
}

for (const p of platformsJson.platforms || []) {
  if (!isAllowedUrl(p.officialUrl)) {
    errors.push(`Non-allowlisted officialUrl on platform ${p.id}: ${p.officialUrl}`);
  }
}

if (errors.length > 0) {
  console.error("Validation FAILED:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

console.log(`Validation PASSED (${moviesJson.movies.length} movies, ${platformsJson.platforms.length} platforms)`);
console.log(`Last updated: ${moviesJson.lastUpdated}`);
console.log(`Breakdown: Hindi=${counts.Hindi}, Gujarati=${counts.Gujarati}, South=${counts.South}, Hollywood=${counts.Hollywood}`);

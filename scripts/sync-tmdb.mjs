import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const moviesPath = path.join(rootDir, "data", "movies.json");

const apiKey = process.env.TMDB_API_KEY;
if (!apiKey) {
  console.error("Missing TMDB_API_KEY environment variable.");
  console.error("Get a free key at https://www.themoviedb.org/settings/api");
  console.error("Usage (PowerShell): $env:TMDB_API_KEY='your_key'; npm run sync:tmdb");
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(moviesPath, "utf8"));
let updated = 0;

for (const movie of data.movies) {
  const cleanTitle = movie.title.split(":")[0].trim();
  const url = `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(cleanTitle)}&year=${movie.year}`;
  try {
    const res = await fetch(url);
    if (!res.ok) continue;
    const json = await res.json();
    const hit = (json.results || []).find((r) => r.poster_path);
    if (hit) {
      movie.posterUrl = `https://image.tmdb.org/t/p/w500${hit.poster_path}`;
      if (!movie.rating.imdb && typeof hit.vote_average === "number" && hit.vote_average > 0) {
        movie.rating.imdbLabel = `TMDB ${hit.vote_average.toFixed(1)}/10 (Verify IMDb)`;
      }
      updated += 1;
      console.log(`Updated poster for: ${movie.title}`);
    }
  } catch (err) {
    console.warn(`Skipped ${movie.title}: ${err.message}`);
  }
}

if (updated > 0) {
  data.lastUpdated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(moviesPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`Saved ${updated} poster updates to data/movies.json`);
} else {
  console.log("No posters updated.");
}

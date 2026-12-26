import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const moviesPath = path.join(rootDir, "data", "movies.json");
const updateLogPath = path.join(rootDir, "data", "update-log.json");

const API_KEY = (process.env.TMDB_API_KEY || "").trim();
if (!API_KEY) {
  console.error("Missing TMDB_API_KEY secret/env var.");
  process.exit(1);
}

const TODAY = new Date().toISOString().slice(0, 10);
const USD_TO_INR = 84;

const LANG_MAP = [
  { code: "hi", language: "Hindi", subLabel: "Hindi", maxNew: 3 },
  { code: "gu", language: "Gujarati", subLabel: "Gujarati", maxNew: 3 },
  { code: "te", language: "South", subLabel: "Telugu", maxNew: 2 },
  { code: "ta", language: "South", subLabel: "Tamil", maxNew: 2 },
  { code: "ml", language: "South", subLabel: "Malayalam", maxNew: 2 },
  { code: "kn", language: "South", subLabel: "Kannada", maxNew: 1 },
  { code: "en", language: "Hollywood", subLabel: "English", maxNew: 3 },
];

const THEMES = {
  Hindi: { gradient: "linear-gradient(155deg, #431407 0%, #9a3412 50%, #d97706 100%)", accent: "#fbbf24", symbol: "✦" },
  Gujarati: { gradient: "linear-gradient(155deg, #0c4a6e 0%, #0369a1 50%, #f59e0b 100%)", accent: "#fde047", symbol: "❋" },
  South: { gradient: "linear-gradient(155deg, #18181b 0%, #713f12 50%, #eab308 100%)", accent: "#fde047", symbol: "⚡" },
  Hollywood: { gradient: "linear-gradient(155deg, #0b1120 0%, #1d4ed8 50%, #dc2626 100%)", accent: "#60a5fa", symbol: "★" },
};

const PROVIDER_COST = {
  netflix: { name: "Netflix", cost: "₹149/mo Mobile – ₹649/mo Premium", url: "https://www.netflix.com/in/" },
  prime: { name: "Amazon Prime Video", cost: "₹1,499/yr Prime · ₹299/mo · Rent ₹79–₹199", url: "https://www.primevideo.com/" },
  hotstar: { name: "JioHotstar", cost: "₹79/mo Mobile · ₹149/mo Super · ₹299/mo Premium", url: "https://www.hotstar.com/in" },
  sonyliv: { name: "SonyLIV", cost: "₹599/yr Mobile · ₹299/mo Premium", url: "https://www.sonyliv.com/" },
  zee5: { name: "ZEE5", cost: "₹99–₹299/mo · ₹699/yr", url: "https://www.zee5.com/" },
  shemaroo: { name: "ShemarooMe", cost: "₹449/3 mo · ₹699/yr", url: "https://www.shemaroome.com/" },
  sunnxt: { name: "Sun NXT", cost: "₹579–₹699/yr Basic · ₹899+/yr Premium", url: "https://www.sunnxt.com/" },
  aha: { name: "Aha", cost: "₹199–₹399/qtr · ₹399+/yr", url: "https://www.aha.video/" },
  apple: { name: "Apple TV+", cost: "₹75/mo (iCloud+ bundle) or Rent/Buy", url: "https://tv.apple.com/in" },
};

function mapProvider(providerName = "") {
  const n = providerName.toLowerCase();
  if (n.includes("netflix")) return PROVIDER_COST.netflix;
  if (n.includes("amazon")) return PROVIDER_COST.prime;
  if (n.includes("hotstar") || n.includes("jiocinema")) return PROVIDER_COST.hotstar;
  if (n.includes("sony")) return PROVIDER_COST.sonyliv;
  if (n.includes("zee")) return PROVIDER_COST.zee5;
  if (n.includes("shemaroo")) return PROVIDER_COST.shemaroo;
  if (n.includes("sun nxt")) return PROVIDER_COST.sunnxt;
  if (n.includes("aha")) return PROVIDER_COST.aha;
  if (n.includes("apple")) return PROVIDER_COST.apple;
  return null;
}

function slugify(title, year) {
  const base = String(title || "movie")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${base}-${year}`;
}

function normalizeTitle(t = "") {
  return String(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function formatBudget(usd, isHollywood) {
  if (!usd || usd <= 0) return "Not Disclosed";
  if (isHollywood) {
    const m = (usd / 1e6).toFixed(0);
    const cr = Math.round((usd * USD_TO_INR) / 1e7);
    return `$${m}M (~₹${cr.toLocaleString("en-IN")} Cr)`;
  }
  const cr = (usd * USD_TO_INR) / 1e7;
  return cr >= 1 ? `~₹${Math.round(cr).toLocaleString("en-IN")} Cr` : `~₹${Math.round(cr * 100)} L`;
}

async function tmdb(endpoint) {
  const sep = endpoint.includes("?") ? "&" : "?";
  const url = `https://api.themoviedb.org/3${endpoint}${sep}api_key=${encodeURIComponent(API_KEY)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB HTTP ${res.status} on ${endpoint}`);
  return res.json();
}

function buildPlatformEntries(detail, title, year) {
  const entries = [];
  const seen = new Set();
  const inProviders = detail?.["watch/providers"]?.results?.IN || {};
  const groups = [
    ...(inProviders.flatrate || []).map((p) => ({ ...p, kind: "OTT" })),
    ...(inProviders.rent || []).map((p) => ({ ...p, kind: "TVoD / Rent" })),
    ...(inProviders.buy || []).map((p) => ({ ...p, kind: "TVoD / Rent" })),
  ];

  for (const p of groups) {
    const mapped = mapProvider(p.provider_name);
    if (!mapped || seen.has(mapped.name)) continue;
    seen.add(mapped.name);
    entries.push({
      name: mapped.name,
      type: p.kind,
      cost: mapped.cost,
      url: mapped.url,
    });
  }

  const hasOtt = entries.some((e) => e.type === "OTT" || e.type === "TVoD / Rent");
  if (!hasOtt) {
    entries.push({
      name: "BookMyShow (Theatres)",
      type: "Theatres",
      cost: "₹150–₹400 avg ticket (+ fees)",
      url: "https://in.bookmyshow.com/",
    });
  }

  const trailer = (detail?.videos?.results || []).find(
    (v) => v.site === "YouTube" && v.type === "Trailer" && v.key
  );
  entries.push({
    name: "YouTube Official Trailer",
    type: "Trailer",
    cost: "Free (Official)",
    url: trailer
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}`
      : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} ${year} official trailer`)}`,
  });

  const imdbId = detail?.external_ids?.imdb_id;
  entries.push({
    name: "IMDb Page",
    type: "Rating",
    cost: "Free",
    url: imdbId
      ? `https://www.imdb.com/title/${encodeURIComponent(imdbId)}/`
      : `https://www.imdb.com/find/?q=${encodeURIComponent(`${title} ${year}`)}`,
  });

  return { entries, hasOtt };
}

function daysAgoIso(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function daysAheadIso(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const data = JSON.parse(fs.readFileSync(moviesPath, "utf8"));
  const existing = data.movies || [];
  const existingIds = new Set(existing.map((m) => m.id));
  const existingKeys = new Set(existing.map((m) => `${normalizeTitle(m.title)}|${m.year}`));
  const existingTmdb = new Set(existing.filter((m) => m.tmdbId).map((m) => m.tmdbId));

  const addedMovies = [];
  const updatedMovies = [];
  const minDate = daysAgoIso(60);
  const maxDate = daysAheadIso(14);

  for (const cfg of LANG_MAP) {
    let addedForLang = 0;
    try {
      const q =
        `/discover/movie?with_original_language=${cfg.code}&region=IN` +
        `&primary_release_date.gte=${minDate}&primary_release_date.lte=${maxDate}` +
        `&sort_by=popularity.desc&include_adult=false&page=1`;
      const list = await tmdb(q);

      for (const hit of list.results || []) {
        if (addedForLang >= cfg.maxNew) break;
        if (!hit.title || !hit.release_date || !hit.poster_path) continue;
        const year = Number(hit.release_date.slice(0, 4));
        const key = `${normalizeTitle(hit.title)}|${year}`;
        if (existingTmdb.has(hit.id) || existingKeys.has(key)) continue;

        let slug = slugify(hit.title, year);
        if (existingIds.has(slug)) slug = `${slug}-${hit.id}`;

        const detail = await tmdb(
          `/movie/${hit.id}?append_to_response=credits,watch/providers,videos,external_ids`
        );

        const director =
          (detail?.credits?.crew || []).find((c) => c.job === "Director")?.name || "TBA";
        const cast = (detail?.credits?.cast || []).slice(0, 6).map((c) => c.name);
        const genres = (detail?.genres || []).map((g) => g.name).slice(0, 4);
        const runtimeMin = Number(detail?.runtime) || 0;
        const runtime = runtimeMin
          ? `${Math.floor(runtimeMin / 60)}h ${runtimeMin % 60}m`
          : "TBA";

        const isHollywood = cfg.language === "Hollywood";
        const budgetStr = formatBudget(detail?.budget, isHollywood);
        const revUsd = Number(detail?.revenue) || 0;
        const wwCr = revUsd > 0 ? Math.round((revUsd * USD_TO_INR) / 1e7) : 0;
        const wwDisplay =
          isHollywood && revUsd > 0
            ? `$${(revUsd / 1e6).toFixed(1)}M (~₹${wwCr.toLocaleString("en-IN")} Cr)`
            : undefined;

        const { entries, hasOtt } = buildPlatformEntries(detail, hit.title, year);
        const status = hasOtt ? "Streaming on OTT" : "In Theatres";
        const vote = typeof detail?.vote_average === "number" && detail.vote_average > 0 ? Number(detail.vote_average.toFixed(1)) : null;
        const theme = THEMES[cfg.language] || THEMES.Hindi;

        const movie = {
          id: slug,
          tmdbId: hit.id,
          title: hit.title,
          language: cfg.language,
          subLanguage: cfg.subLabel,
          year,
          releaseDate: hit.release_date,
          status,
          genre: genres.length ? genres : ["Drama"],
          runtime,
          director,
          cast: cast.length ? cast : ["Ensemble Cast"],
          synopsis: (detail?.overview || `${hit.title} (${year}) — ${cfg.subLabel} release.`).trim(),
          rating: {
            imdb: null,
            imdbLabel: vote ? `TMDB ${vote}/10 (Auto-discovered)` : "Auto-discovered (Verify on IMDb)",
            verdict: status,
          },
          posterTheme: {
            gradient: theme.gradient,
            accent: theme.accent,
            symbol: theme.symbol,
            tagline: `NEW ${cfg.language.toUpperCase()} · ${year}`,
          },
          posterUrl: `https://image.tmdb.org/t/p/w500${hit.poster_path}`,
          boxOffice: {
            indiaNetCr: 0,
            worldwideGrossCr: wwCr,
            ...(wwDisplay ? { worldwideDisplay: wwDisplay } : {}),
            budget: budgetStr,
            verdict: revUsd > 0 ? "Reported Revenue" : status === "In Theatres" ? "Running in Theatres" : "Streaming Now",
            source: "TMDB API (Auto-Discovery)",
            dayWiseNote: "Auto-added via GitHub Actions. Update verified India day-wise numbers via Admin Panel when trade figures publish.",
            dayWise:
              wwCr > 0
                ? [{ day: 1, label: "Reported WW Gross", indiaNetCr: wwCr, note: "Source: TMDB API", isAggregate: true }]
                : [],
          },
          platforms: entries,
          addedBy: "auto",
          addedAt: TODAY,
        };

        existing.push(movie);
        existingIds.add(slug);
        existingKeys.add(key);
        existingTmdb.add(hit.id);
        addedForLang += 1;
        addedMovies.push({
          id: movie.id,
          title: movie.title,
          language: movie.language,
          releaseDate: movie.releaseDate,
          status: movie.status,
        });
        console.log(`ADDED | ${cfg.language} (${cfg.subLabel}) | ${movie.title} (${movie.releaseDate})`);
      }
    } catch (err) {
      console.warn(`WARN [${cfg.code}]: ${err.message}`);
    }
  }

  // Refresh poster/budget/OTT for existing auto-added movies that have tmdbId
  for (const m of existing) {
    if (!m.tmdbId || m.addedBy !== "auto") continue;
    try {
      const detail = await tmdb(`/movie/${m.tmdbId}?append_to_response=watch/providers,videos,external_ids`);
      let changed = false;
      if (!m.posterUrl && detail.poster_path) {
        m.posterUrl = `https://image.tmdb.org/t/p/w500${detail.poster_path}`;
        changed = true;
      }
      if ((!m.boxOffice.budget || m.boxOffice.budget === "Not Disclosed") && detail.budget > 0) {
        m.boxOffice.budget = formatBudget(detail.budget, m.language === "Hollywood");
        changed = true;
      }
      const { entries, hasOtt } = buildPlatformEntries(detail, m.title, m.year);
      if (hasOtt && m.status !== "Streaming on OTT") {
        m.status = "Streaming on OTT";
        m.platforms = entries;
        changed = true;
      }
      if (changed) {
        updatedMovies.push({ id: m.id, title: m.title, change: "Refreshed poster/budget/OTT availability via TMDB" });
      }
    } catch {
      // ignore individual failures
    }
  }

  if (addedMovies.length === 0 && updatedMovies.length === 0) {
    console.log("No new movies or updates found today.");
    return;
  }

  data.lastUpdated = TODAY;
  fs.writeFileSync(moviesPath, JSON.stringify(data, null, 2) + "\n", "utf8");

  let log = { lastRun: null, schedule: "Daily at 9:00 AM IST (GitHub Actions)", runs: [] };
  if (fs.existsSync(updateLogPath)) {
    try {
      log = JSON.parse(fs.readFileSync(updateLogPath, "utf8"));
    } catch {
      // reset cleanly
    }
  }
  log.lastRun = new Date().toISOString();
  log.schedule = "Daily at 9:00 AM IST (GitHub Actions Cloud)";
  log.runs = [
    {
      date: TODAY,
      timestamp: log.lastRun,
      source: "GitHub Actions Auto-Discovery (TMDB)",
      validation: `Pending (${existing.length} movies)`,
      summary: `Automatically added ${addedMovies.length} new movie(s) and updated ${updatedMovies.length} existing entry(ies) across Hindi, Gujarati, South & Hollywood.`,
      addedMovies,
      updatedMovies,
    },
    ...(log.runs || []).slice(0, 29),
  ];
  fs.writeFileSync(updateLogPath, JSON.stringify(log, null, 2) + "\n", "utf8");
  console.log(`Saved ${addedMovies.length} added, ${updatedMovies.length} updated.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

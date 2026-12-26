import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const moviesPath = path.join(rootDir, "data", "movies.json");
const updateLogPath = path.join(rootDir, "data", "update-log.json");

const API_KEY = (process.env.TMDB_API_KEY || "").trim();
const DRY_RUN = process.argv.includes("--dry-run");
const TODAY = new Date().toISOString().slice(0, 10);
const CURRENT_YEAR = Number(TODAY.slice(0, 4));
const USD_TO_INR = 84;
const UA = "MovieInfoAutoUpdater/1.0 (https://movie-info-jbqh.onrender.com; legal movie discovery)";

const THEMES = {
  Hindi: { gradient: "linear-gradient(155deg, #431407 0%, #9a3412 50%, #d97706 100%)", accent: "#fbbf24", symbol: "✦" },
  Gujarati: { gradient: "linear-gradient(155deg, #0c4a6e 0%, #0369a1 50%, #f59e0b 100%)", accent: "#fde047", symbol: "❋" },
  South: { gradient: "linear-gradient(155deg, #18181b 0%, #713f12 50%, #eab308 100%)", accent: "#fde047", symbol: "⚡" },
  Hollywood: { gradient: "linear-gradient(155deg, #0b1120 0%, #1d4ed8 50%, #dc2626 100%)", accent: "#60a5fa", symbol: "★" },
};

const WIKI_LISTS = [
  { page: `List_of_Hindi_films_of_${CURRENT_YEAR}`, language: "Hindi", subLabel: "Hindi", maxNew: 3 },
  { page: `List_of_Gujarati_films_of_${CURRENT_YEAR}`, language: "Gujarati", subLabel: "Gujarati", maxNew: 3 },
  { page: `List_of_Telugu_films_of_${CURRENT_YEAR}`, language: "South", subLabel: "Telugu", maxNew: 2 },
  { page: `List_of_Tamil_films_of_${CURRENT_YEAR}`, language: "South", subLabel: "Tamil", maxNew: 2 },
  { page: `List_of_Malayalam_films_of_${CURRENT_YEAR}`, language: "South", subLabel: "Malayalam", maxNew: 2 },
  { page: `List_of_Kannada_films_of_${CURRENT_YEAR}`, language: "South", subLabel: "Kannada", maxNew: 1 },
  { page: `List_of_American_films_of_${CURRENT_YEAR}`, language: "Hollywood", subLabel: "English", maxNew: 3 },
];

const TMDB_LANGS = [
  { code: "hi", language: "Hindi", subLabel: "Hindi", maxNew: 3 },
  { code: "gu", language: "Gujarati", subLabel: "Gujarati", maxNew: 3 },
  { code: "te", language: "South", subLabel: "Telugu", maxNew: 2 },
  { code: "ta", language: "South", subLabel: "Tamil", maxNew: 2 },
  { code: "ml", language: "South", subLabel: "Malayalam", maxNew: 2 },
  { code: "kn", language: "South", subLabel: "Kannada", maxNew: 1 },
  { code: "en", language: "Hollywood", subLabel: "English", maxNew: 3 },
];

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
  return `${base || "movie"}-${year}`;
}

function normalizeTitle(t = "") {
  return String(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isAllowedPosterUrl(url = "") {
  return /^https:\/\/(upload\.wikimedia\.org|thumb\.wikimedia\.org|image\.tmdb\.org)\//.test(url);
}

function stripWikiMarkup(raw = "") {
  return raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<ref[^/>]*\/>/gi, "")
    .replace(/<br\s*\/?>/gi, ", ")
    .replace(/\{\{plainlist\|([\s\S]*?)\}\}/gi, "$1")
    .replace(/\{\{ubl\|([\s\S]*?)\}\}/gi, "$1")
    .replace(/\{\{hlist\|([\s\S]*?)\}\}/gi, "$1")
    .replace(/\{\{[^}]*\}\}/g, "")
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/''+/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractInfoboxField(wikitext, fieldName) {
  const re = new RegExp(`^\\|\\s*${fieldName}\\s*=\\s*([\\s\\S]*?)(?=\\n\\||\\n\\}\\}|$)`, "im");
  const m = wikitext.match(re);
  if (!m) return "";
  return stripWikiMarkup(m[1]).replace(/^[*\s,]+|[*\s,]+$/g, "").trim();
}

function extractCroreNumber(text = "") {
  const m = text.match(/([\d,]+(?:\.\d+)?)\s*(?:crore|cr)/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function extractReleaseDateFromWikitext(wikitext) {
  const f = wikitext.match(/\{\{film date\|([^}]+)\}\}/i);
  if (f) {
    const nums = f[1].match(/(\d{4})\|(\d{1,2})\|(\d{1,2})/);
    if (nums) {
      return `${nums[1]}-${nums[2].padStart(2, "0")}-${nums[3].padStart(2, "0")}`;
    }
  }
  const s = wikitext.match(/\{\{start date\|(\d{4})\|(\d{1,2})\|(\d{1,2})/i);
  if (s) {
    return `${s[1]}-${s[2].padStart(2, "0")}-${s[3].padStart(2, "0")}`;
  }
  return "";
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) return null;
  return res.json();
}

async function saveResults(data, addedMovies, updatedMovies, sourceLabel) {
  if (addedMovies.length === 0 && updatedMovies.length === 0) {
    console.log("No new movies or updates found today (exit 0 OK).");
    return;
  }

  if (DRY_RUN) {
    console.log(`[DRY RUN] Would add ${addedMovies.length} movie(s), update ${updatedMovies.length}.`);
    for (const m of addedMovies) console.log(`  + ${m.language} | ${m.title} (${m.releaseDate})`);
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
      source: sourceLabel,
      validation: `Completed (${data.movies.length} movies)`,
      summary: `Automatically added ${addedMovies.length} new movie(s) and updated ${updatedMovies.length} existing entry(ies) across Hindi, Gujarati, South & Hollywood.`,
      addedMovies,
      updatedMovies,
    },
    ...(log.runs || []).slice(0, 29),
  ];
  fs.writeFileSync(updateLogPath, JSON.stringify(log, null, 2) + "\n", "utf8");
  console.log(`Saved ${addedMovies.length} added, ${updatedMovies.length} updated.`);
}

async function runWikipediaMode() {
  console.log("Running in KEYLESS Wikipedia Auto-Discovery mode (no API key required)...");
  const data = JSON.parse(fs.readFileSync(moviesPath, "utf8"));
  const existing = data.movies || [];
  const existingIds = new Set(existing.map((m) => m.id));
  const existingKeys = new Set(existing.map((m) => `${normalizeTitle(m.title)}|${m.year}`));

  const addedMovies = [];
  const updatedMovies = [];

  for (const cfg of WIKI_LISTS) {
    let addedForLang = 0;
    try {
      const apiUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(cfg.page)}&prop=revisions&rvprop=content&rvslots=main&format=json`;
      const json = await fetchJson(apiUrl);
      const page = Object.values(json?.query?.pages || {})[0];
      const wikitext = page?.revisions?.[0]?.slots?.main?.["*"] || "";
      if (!wikitext) {
        console.log(`SKIP (list not found): ${cfg.page}`);
        continue;
      }

      // Extract linked italic film titles: ''[[Page Title|Display]]'' or ''[[Title]]''
      const seenTitles = new Set();
      const candidates = [];
      const linkRe = /''\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]''/g;
      let match;
      while ((match = linkRe.exec(wikitext)) !== null) {
        const wikiTitle = match[1].trim();
        const displayTitle = (match[2] || match[1]).replace(/\s*\([^)]*film\)\s*/i, "").trim();
        if (!wikiTitle || !displayTitle || wikiTitle.startsWith("List of ") || wikiTitle.includes(":")) continue;
        if (seenTitles.has(wikiTitle)) continue;
        seenTitles.add(wikiTitle);
        candidates.push({ wikiTitle, displayTitle });
      }

      // Scan from newest entries backward so recent/December releases get checked first!
      const recentCandidates = candidates.slice(-30).reverse();

      for (const cand of recentCandidates) {
        if (addedForLang >= cfg.maxNew) break;
        const key = `${normalizeTitle(cand.displayTitle)}|${CURRENT_YEAR}`;
        if (existingKeys.has(key)) continue;

        const sum = await fetchJson(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cand.wikiTitle.replaceAll(" ", "_"))}`
        );
        if (!sum || sum.type === "disambiguation" || !sum.extract) continue;
        if (!/film|movie/i.test(sum.description || sum.extract.slice(0, 120))) continue;

        const posterRaw = (sum.thumbnail?.source || "").split("?")[0];
        const posterUrl = isAllowedPosterUrl(posterRaw) ? posterRaw : "";
        if (!posterUrl) continue; // Prefer verified real posters

        // Fetch movie wikitext for release date, director, cast, budget, box office
        const mJson = await fetchJson(
          `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(sum.title)}&prop=revisions&rvprop=content&rvslots=main&format=json`
        );
        const mPage = Object.values(mJson?.query?.pages || {})[0];
        const mWiki = mPage?.revisions?.[0]?.slots?.main?.["*"] || "";

        const releaseDate = extractReleaseDateFromWikitext(mWiki) || `${CURRENT_YEAR}-12-01`;
        const year = Number(releaseDate.slice(0, 4)) || CURRENT_YEAR;
        if (year !== CURRENT_YEAR) continue;
        if (existingKeys.has(`${normalizeTitle(cand.displayTitle)}|${year}`)) continue;

        const director = extractInfoboxField(mWiki, "director") || "TBA";
        const starringRaw = extractInfoboxField(mWiki, "starring");
        const cast = starringRaw
          ? starringRaw.split(/,\s*/).filter(Boolean).slice(0, 6)
          : ["Ensemble Cast"];
        const runtime = extractInfoboxField(mWiki, "runtime") || "TBA";
        const budgetRaw = extractInfoboxField(mWiki, "budget");
        const grossRaw = extractInfoboxField(mWiki, "gross");

        const budget = budgetRaw && budgetRaw.length < 40 ? budgetRaw : "Not Disclosed";
        const wwNum = extractCroreNumber(grossRaw) || 0;
        const wwDisplay =
          cfg.language === "Hollywood" && grossRaw && grossRaw.length < 40 ? grossRaw : undefined;

        const cleanTitle = cand.displayTitle;
        let slug = slugify(cleanTitle, year);
        if (existingIds.has(slug)) slug = `${slug}-wiki`;

        const theme = THEMES[cfg.language] || THEMES.Hindi;
        const status = releaseDate <= TODAY ? "In Theatres" : "In Theatres";

        const movie = {
          id: slug,
          title: cleanTitle,
          language: cfg.language,
          subLanguage: cfg.subLabel,
          year,
          releaseDate,
          status,
          genre: ["Drama"],
          runtime: runtime.length < 24 ? runtime : "TBA",
          director: director.length < 60 ? director : director.split(",")[0].trim(),
          cast,
          synopsis: sum.extract.slice(0, 320).trim(),
          rating: {
            imdb: null,
            imdbLabel: "Auto-discovered (Verify on IMDb)",
            verdict: "New Release",
          },
          posterTheme: {
            gradient: theme.gradient,
            accent: theme.accent,
            symbol: theme.symbol,
            tagline: `NEW ${cfg.language.toUpperCase()} · ${year}`,
          },
          posterUrl,
          boxOffice: {
            indiaNetCr: 0,
            worldwideGrossCr: wwNum,
            ...(wwDisplay ? { worldwideDisplay: wwDisplay } : {}),
            budget,
            verdict: grossRaw ? "Reported Gross" : "New / Tracking",
            source: "Wikipedia Auto-Discovery",
            dayWiseNote: "Auto-discovered via keyless GitHub Actions (Wikipedia). Update verified day-wise ₹ Cr figures via Admin Panel.",
            dayWise:
              wwNum > 0
                ? [{ day: 1, label: "Reported Gross", indiaNetCr: wwNum, note: grossRaw.slice(0, 60), isAggregate: true }]
                : [],
          },
          platforms: [
            {
              name: "BookMyShow (Theatres)",
              type: "Theatres",
              cost: "₹150–₹400 avg ticket (+ fees)",
              url: "https://in.bookmyshow.com/",
            },
            {
              name: "YouTube Official Trailer",
              type: "Trailer",
              cost: "Free (Official)",
              url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${cleanTitle} ${year} official trailer`)}`,
            },
            {
              name: "IMDb Page",
              type: "Rating",
              cost: "Free",
              url: `https://www.imdb.com/find/?q=${encodeURIComponent(`${cleanTitle} ${year}`)}`,
            },
          ],
          addedBy: "auto",
          addedAt: TODAY,
        };

        existing.push(movie);
        existingIds.add(slug);
        existingKeys.add(`${normalizeTitle(cleanTitle)}|${year}`);
        addedForLang += 1;
        addedMovies.push({
          id: movie.id,
          title: movie.title,
          language: movie.language,
          releaseDate: movie.releaseDate,
          status: movie.status,
        });
        console.log(`ADDED | ${cfg.language} (${cfg.subLabel}) | ${movie.title} (${movie.releaseDate})`);
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch (err) {
      console.warn(`WARN [${cfg.page}]: ${err.message}`);
    }
  }

  // Also refresh existing In Theatres movies from Wikipedia (budget & updated gross snapshot)
  for (const m of existing) {
    if (m.status !== "In Theatres") continue;
    try {
      const sum = await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(`${m.title} (${m.year} film)`.replaceAll(" ", "_"))}`
      ) || await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(m.title.replaceAll(" ", "_"))}`
      );
      if (!sum?.title || sum.type === "disambiguation") continue;
      if (!/film|movie/i.test(sum.description || sum.extract?.slice(0, 120) || "")) continue;

      const mJson = await fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(sum.title)}&prop=revisions&rvprop=content&rvslots=main&format=json`
      );
      const mPage = Object.values(mJson?.query?.pages || {})[0];
      const mWiki = mPage?.revisions?.[0]?.slots?.main?.["*"] || "";
      if (!mWiki) continue;

      let changed = false;
      const budgetRaw = extractInfoboxField(mWiki, "budget");
      if ((!m.boxOffice.budget || m.boxOffice.budget === "Not Disclosed") && budgetRaw && budgetRaw.length < 40) {
        m.boxOffice.budget = budgetRaw;
        changed = true;
      }

      const grossRaw = extractInfoboxField(mWiki, "gross");
      const grossCr = extractCroreNumber(grossRaw);
      if (grossCr && grossCr > (Number(m.boxOffice.worldwideGrossCr) || 0)) {
        m.boxOffice.worldwideGrossCr = grossCr;
        if (!Array.isArray(m.boxOffice.dayWise)) m.boxOffice.dayWise = [];
        m.boxOffice.dayWise.push({
          day: m.boxOffice.dayWise.length + 1,
          label: `Running Total (${TODAY})`,
          indiaNetCr: grossCr,
          note: `Auto-refreshed gross: ${grossRaw.slice(0, 60)}`,
          isAggregate: true,
        });
        changed = true;
      }

      if (changed) {
        updatedMovies.push({ id: m.id, title: m.title, change: "Refreshed budget / latest gross from Wikipedia" });
      }
      await new Promise((r) => setTimeout(r, 100));
    } catch {
      // ignore individual refresh failures
    }
  }

  await saveResults(data, addedMovies, updatedMovies, "GitHub Actions Auto-Discovery (Wikipedia — No API Key)");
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
    entries.push({ name: mapped.name, type: p.kind, cost: mapped.cost, url: mapped.url });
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

async function runTmdbMode() {
  console.log("Running in TMDB API Auto-Discovery mode...");
  const data = JSON.parse(fs.readFileSync(moviesPath, "utf8"));
  const existing = data.movies || [];
  const existingIds = new Set(existing.map((m) => m.id));
  const existingKeys = new Set(existing.map((m) => `${normalizeTitle(m.title)}|${m.year}`));
  const existingTmdb = new Set(existing.filter((m) => m.tmdbId).map((m) => m.tmdbId));

  const addedMovies = [];
  const updatedMovies = [];
  const dMin = new Date(); dMin.setUTCDate(dMin.getUTCDate() - 60);
  const dMax = new Date(); dMax.setUTCDate(dMax.getUTCDate() + 14);
  const minDate = dMin.toISOString().slice(0, 10);
  const maxDate = dMax.toISOString().slice(0, 10);

  for (const cfg of TMDB_LANGS) {
    let addedForLang = 0;
    try {
      const list = await tmdb(
        `/discover/movie?with_original_language=${cfg.code}&region=IN&primary_release_date.gte=${minDate}&primary_release_date.lte=${maxDate}&sort_by=popularity.desc&include_adult=false&page=1`
      );
      for (const hit of list.results || []) {
        if (addedForLang >= cfg.maxNew) break;
        if (!hit.title || !hit.release_date || !hit.poster_path) continue;
        const year = Number(hit.release_date.slice(0, 4));
        const key = `${normalizeTitle(hit.title)}|${year}`;
        if (existingTmdb.has(hit.id) || existingKeys.has(key)) continue;

        let slug = slugify(hit.title, year);
        if (existingIds.has(slug)) slug = `${slug}-${hit.id}`;
        const detail = await tmdb(`/movie/${hit.id}?append_to_response=credits,watch/providers,videos,external_ids`);
        const isHollywood = cfg.language === "Hollywood";
        const budgetUsd = Number(detail?.budget) || 0;
        const budgetStr =
          budgetUsd > 0
            ? isHollywood
              ? `$${Math.round(budgetUsd / 1e6)}M (~₹${Math.round((budgetUsd * USD_TO_INR) / 1e7).toLocaleString("en-IN")} Cr)`
              : `~₹${Math.round((budgetUsd * USD_TO_INR) / 1e7)} Cr`
            : "Not Disclosed";
        const revUsd = Number(detail?.revenue) || 0;
        const wwCr = revUsd > 0 ? Math.round((revUsd * USD_TO_INR) / 1e7) : 0;
        const { entries, hasOtt } = buildPlatformEntries(detail, hit.title, year);
        const status = hasOtt ? "Streaming on OTT" : "In Theatres";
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
          genre: (detail?.genres || []).map((g) => g.name).slice(0, 4) || ["Drama"],
          runtime: detail?.runtime ? `${Math.floor(detail.runtime / 60)}h ${detail.runtime % 60}m` : "TBA",
          director: (detail?.credits?.crew || []).find((c) => c.job === "Director")?.name || "TBA",
          cast: (detail?.credits?.cast || []).slice(0, 6).map((c) => c.name),
          synopsis: (detail?.overview || `${hit.title} (${year})`).trim(),
          rating: {
            imdb: null,
            imdbLabel: detail?.vote_average ? `TMDB ${detail.vote_average.toFixed(1)}/10` : "Verify on IMDb",
            verdict: status,
          },
          posterTheme: { gradient: theme.gradient, accent: theme.accent, symbol: theme.symbol, tagline: `NEW ${cfg.language.toUpperCase()} · ${year}` },
          posterUrl: `https://image.tmdb.org/t/p/w500${hit.poster_path}`,
          boxOffice: {
            indiaNetCr: 0,
            worldwideGrossCr: wwCr,
            budget: budgetStr,
            verdict: status,
            source: "TMDB API (Auto-Discovery)",
            dayWiseNote: "Auto-added via GitHub Actions (TMDB).",
            dayWise: wwCr > 0 ? [{ day: 1, label: "Reported WW Gross", indiaNetCr: wwCr, note: "TMDB API", isAggregate: true }] : [],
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
        addedMovies.push({ id: movie.id, title: movie.title, language: movie.language, releaseDate: movie.releaseDate, status: movie.status });
        console.log(`ADDED | ${cfg.language} | ${movie.title} (${movie.releaseDate})`);
      }
    } catch (err) {
      console.warn(`WARN [${cfg.code}]: ${err.message}`);
    }
  }

  await saveResults(data, addedMovies, updatedMovies, "GitHub Actions Auto-Discovery (TMDB API)");
}

(API_KEY ? runTmdbMode() : runWikipediaMode()).catch((err) => {
  console.error(err);
  process.exit(1);
});

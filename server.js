import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, "");
const GOOGLE_SITE_VERIFICATION = (process.env.GOOGLE_SITE_VERIFICATION || "").trim();
const DATA_DIR = path.join(__dirname, "data");
const MOVIES_PATH = path.join(DATA_DIR, "movies.json");
const PLATFORMS_PATH = path.join(DATA_DIR, "platforms.json");
const UPDATE_LOG_PATH = path.join(DATA_DIR, "update-log.json");
const AUTH_PATH = path.join(DATA_DIR, ".admin-auth.json");

const ALLOWED_LANGUAGES = new Set(["Hindi", "Gujarati", "South", "Hollywood"]);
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

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function escHtml(s = "") {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtCr(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
  const num = Number(val);
  if (num > 0 && num < 1) return `₹${(num * 100).toFixed(0)} L`;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
}

function getBaseUrl(req) {
  const host = String(req?.headers?.host || "").trim();
  const protoHeader = String(req?.headers?.["x-forwarded-proto"] || "").split(",")[0].trim();
  if (PUBLIC_BASE_URL && !(!host.includes("localhost") && !host.includes("127.0.0.1") && PUBLIC_BASE_URL === "https://movie-info.onrender.com" && host.endsWith(".onrender.com"))) {
    return PUBLIC_BASE_URL;
  }
  if (host) {
    const proto = protoHeader || (host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return PUBLIC_BASE_URL;
}

const CATEGORY_PAGES = {
  "hindi-movies": {
    language: "Hindi",
    heading: "Latest Hindi (Bollywood) Movies 2026",
    title: "Latest Hindi Movies 2026 — Box Office, Budget, Day-Wise Collection & OTT | Movie Info",
    description: "Complete list of latest Hindi Bollywood movies 2026 with official posters, production budgets, IMDb ratings, day-wise box office collections, and legal OTT streaming links & prices (Netflix, JioHotstar, Prime Video).",
  },
  "gujarati-movies": {
    language: "Gujarati",
    heading: "Latest Gujarati Movies 2025–2026",
    title: "Latest Gujarati Movies 2025–2026 — Box Office, Budget, ShemarooMe & OTT | Movie Info",
    description: "Discover hit Gujarati (Gollywood) movies with official posters, budgets, total & day-wise box office collections, and legal OTT links on ShemarooMe, Netflix, Prime Video, and SonyLIV.",
  },
  "south-movies": {
    language: "South",
    heading: "Latest South Indian Movies 2026 (Telugu · Tamil · Kannada · Malayalam)",
    title: "Latest South Indian Movies 2026 — Box Office, Budget & Legal OTT | Movie Info",
    description: "Track the biggest 2026 Telugu, Tamil, Kannada, and Malayalam movies with budgets, day-wise box office collections, official posters, and legal watch links on Prime Video, Netflix, JioHotstar & Sun NXT.",
  },
  "hollywood-movies": {
    language: "Hollywood",
    heading: "Latest Hollywood Movies 2026 in India",
    title: "Latest Hollywood Movies 2026 in India — Box Office, Budget & Legal OTT | Movie Info",
    description: "Find latest 2026 Hollywood blockbusters in India with production budgets, India Net & Worldwide USD box office collections, IMDb ratings, and legal OTT/rental pricing on Netflix, JioHotstar, Prime Video & Apple TV+.",
  },
};

function renderCategorySeoPage(slug, allMovies, baseUrl) {
  const cfg = CATEGORY_PAGES[slug];
  const canonical = `${baseUrl}/${slug}`;
  const list = allMovies
    .filter((m) => m.language === cfg.language)
    .sort((a, b) => (b.boxOffice?.worldwideGrossCr || 0) - (a.boxOffice?.worldwideGrossCr || 0));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: cfg.heading,
    description: cfg.description,
    url: canonical,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: list.map((m, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${baseUrl}/movies/${encodeURIComponent(m.id)}`,
        name: `${m.title} (${m.year})`,
      })),
    },
  };

  const otherCats = Object.entries(CATEGORY_PAGES)
    .filter(([k]) => k !== slug)
    .map(([k, v]) => `<a class="btn-secondary" href="/${k}">${escHtml(v.language)} Movies</a>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(cfg.title)}</title>
  <meta name="description" content="${escHtml(cfg.description)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${escHtml(canonical)}" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Movie Info" />
  <meta property="og:title" content="${escHtml(cfg.title)}" />
  <meta property="og:description" content="${escHtml(cfg.description)}" />
  <meta property="og:url" content="${escHtml(canonical)}" />
  ${list[0]?.posterUrl ? `<meta property="og:image" content="${escHtml(list[0].posterUrl)}" />` : ""}
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/styles.css?v=4" />
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/">
        <span class="brand-mark">MI</span>
        <span class="brand-text">
          <strong>Movie <span class="accent">Info</span></strong>
          <small>Hindi · Gujarati · South · Hollywood · by Nikhil Fumakiya</small>
        </span>
      </a>
      <nav class="main-nav">
        <a href="/">Home</a>
        <a href="/hindi-movies">Hindi</a>
        <a href="/gujarati-movies">Gujarati</a>
        <a href="/south-movies">South</a>
        <a href="/hollywood-movies">Hollywood</a>
      </nav>
    </div>
  </header>

  <main class="container seo-movie-main">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="/">Home</a> › <span>${escHtml(cfg.language)} Movies</span>
    </nav>
    <h1 style="font-size:clamp(1.75rem,3vw,2.4rem);margin-bottom:0.45rem">${escHtml(cfg.heading)}</h1>
    <p class="muted" style="max-width:68ch;margin:0 0 1.4rem">${escHtml(cfg.description)}</p>

    <div class="movie-grid">
      ${list.map((m) => {
        const ww = m.boxOffice?.worldwideDisplay || fmtCr(m.boxOffice?.worldwideGrossCr);
        const budget = m.boxOffice?.budget || "Not Disclosed";
        const watch = (m.platforms || []).find((p) => p.type === "OTT" || p.type === "TVoD / Rent" || p.type === "Theatres") || m.platforms?.[0];
        return `
        <a class="movie-card" href="/movies/${encodeURIComponent(m.id)}">
          <div class="poster-art ${m.posterUrl ? "has-photo" : ""}" style="background:${escHtml(m.posterTheme?.gradient || "#151824")}">
            ${m.posterUrl ? `<img class="poster-photo" src="${escHtml(m.posterUrl)}" alt="${escHtml(m.title)} official poster" loading="lazy" referrerpolicy="no-referrer" />` : ""}
            <div class="poster-top">
              <span class="badge-lang">${escHtml(m.language)}</span>
              <span class="badge-status ${m.status === "In Theatres" ? "theatres" : "ott"}">${m.status === "In Theatres" ? "Theatres" : "OTT"}</span>
            </div>
            <div class="poster-bottom">
              <div class="poster-tagline">${escHtml(m.posterTheme?.tagline || "")}</div>
              <div class="poster-title">${escHtml(m.title)}</div>
              <div class="poster-sub">${escHtml(m.releaseDate)} · ${escHtml(m.subLanguage)}</div>
            </div>
          </div>
          <div class="card-body">
            <div class="card-bo">
              <div class="bo-pill full"><span>Budget</span><strong style="color:#cbd5e1;font-size:0.84rem">${escHtml(budget)}</strong></div>
              <div class="bo-pill"><span>India Net</span><strong>${escHtml(fmtCr(m.boxOffice?.indiaNetCr))}</strong></div>
              <div class="bo-pill"><span>Worldwide</span><strong>${escHtml(ww)}</strong></div>
            </div>
            ${watch ? `<div class="card-platform"><strong>${escHtml(watch.name)}</strong><span>${escHtml(watch.cost)}</span></div>` : ""}
          </div>
        </a>`;
      }).join("")}
    </div>

    <div class="share-row" style="margin-top:2rem">
      <a class="btn-primary" href="/">View All Movies</a>
      ${otherCats}
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div><strong>Movie <span class="accent">Info</span></strong><p class="muted small">100% legal links only — no piracy. Box office figures are trade estimates.</p></div>
      <div class="footer-right"><a href="/" class="text-link">← Back to Movie Info Home</a><p class="small" style="margin-top:0.45rem;color:#e5e7eb">Developed by <strong class="accent">Nikhil Fumakiya</strong></p></div>
    </div>
  </footer>
</body>
</html>`;
}

function renderMovieSeoPage(movie, allMovies, baseUrl) {
  const canonical = `${baseUrl}/movies/${encodeURIComponent(movie.id)}`;
  const ww = movie.boxOffice?.worldwideDisplay || fmtCr(movie.boxOffice?.worldwideGrossCr);
  const budget = movie.boxOffice?.budget || "Not Disclosed";
  const watch =
    (movie.platforms || []).find((p) => p.type === "OTT" || p.type === "TVoD / Rent") ||
    (movie.platforms || []).find((p) => p.type === "Theatres") ||
    movie.platforms?.[0];

  const desc = `${movie.title} (${movie.year}) ${movie.subLanguage} movie: release date ${movie.releaseDate}, budget ${budget}, India Net ${fmtCr(movie.boxOffice?.indiaNetCr)}, Worldwide ${ww}, day-wise box office collection, and legal watch on ${watch ? watch.name : "official platforms"}.`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: movie.title,
    datePublished: movie.releaseDate,
    description: movie.synopsis || desc,
    image: movie.posterUrl || `${baseUrl}/favicon.svg`,
    url: canonical,
    inLanguage: movie.subLanguage || movie.language,
    genre: movie.genre || [],
    director: movie.director ? { "@type": "Person", name: movie.director } : undefined,
    actor: (movie.cast || []).map((name) => ({ "@type": "Person", name })),
    aggregateRating: movie.rating?.imdb
      ? {
          "@type": "AggregateRating",
          ratingValue: movie.rating.imdb,
          bestRating: 10,
          ratingCount: 1000,
        }
      : undefined,
  };

  const related = allMovies
    .filter((m) => m.id !== movie.id && m.language === movie.language)
    .slice(0, 4);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(movie.title)} (${escHtml(movie.year)}) — Box Office, Budget, Rating &amp; Legal OTT | Movie Info</title>
  <meta name="description" content="${escHtml(desc)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${escHtml(canonical)}" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta property="og:type" content="video.movie" />
  <meta property="og:site_name" content="Movie Info" />
  <meta property="og:title" content="${escHtml(movie.title)} (${escHtml(movie.year)}) — Budget, Box Office &amp; Legal OTT" />
  <meta property="og:description" content="${escHtml(desc)}" />
  <meta property="og:url" content="${escHtml(canonical)}" />
  ${movie.posterUrl ? `<meta property="og:image" content="${escHtml(movie.posterUrl)}" />` : ""}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escHtml(movie.title)} — Box Office &amp; OTT Info" />
  <meta name="twitter:description" content="${escHtml(desc)}" />
  ${movie.posterUrl ? `<meta name="twitter:image" content="${escHtml(movie.posterUrl)}" />` : ""}
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/styles.css?v=4" />
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/">
        <span class="brand-mark">MI</span>
        <span class="brand-text">
          <strong>Movie <span class="accent">Info</span></strong>
          <small>Hindi · Gujarati · South · Hollywood · by Nikhil Fumakiya</small>
        </span>
      </a>
      <nav class="main-nav">
        <a href="/#catalog">All Movies</a>
        <a href="/#box-office-board">Box Office</a>
        <a href="/#pricing-guide">OTT Prices</a>
      </nav>
    </div>
  </header>

  <main class="container seo-movie-main">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="/">Home</a> › <a href="/#catalog">${escHtml(movie.language)} Movies</a> › <span>${escHtml(movie.title)}</span>
    </nav>

    <article class="seo-movie-card">
      <div class="seo-movie-hero">
        <div class="seo-poster" style="background:${escHtml(movie.posterTheme?.gradient || "#151824")}">
          ${movie.posterUrl ? `<img src="${escHtml(movie.posterUrl)}" alt="${escHtml(movie.title)} official poster" referrerpolicy="no-referrer" />` : `<span style="font-size:3rem">${escHtml(movie.posterTheme?.symbol || "★")}</span>`}
        </div>
        <div>
          <div class="pill-row" style="margin-bottom:0.6rem">
            <span class="legal-pill">${escHtml(movie.language)}</span>
            <span class="update-pill">${escHtml(movie.status)}</span>
            ${movie.rating?.imdb ? `<span class="legal-pill">★ IMDb ${escHtml(movie.rating.imdb)}/10</span>` : ""}
          </div>
          <h1>${escHtml(movie.title)} (${escHtml(movie.year)})</h1>
          <p class="muted" style="margin:0.4rem 0 0.9rem">
            ${escHtml(movie.subLanguage)} · Release Date: <strong>${escHtml(movie.releaseDate)}</strong> · ${escHtml(movie.runtime || "TBA")} · Director: <strong>${escHtml(movie.director || "TBA")}</strong>
          </p>
          <p style="color:#e5e7eb;margin:0 0 1rem">${escHtml(movie.synopsis || "")}</p>
          <div class="cast-row">
            ${(movie.cast || []).map((c) => `<span class="cast-pill">${escHtml(c)}</span>`).join("")}
          </div>
          <div class="share-row">
            <a class="btn-primary" href="https://wa.me/?text=${encodeURIComponent(`${movie.title} (${movie.year}) — Budget: ${budget}, WW Gross: ${ww}, Legal Watch & Day-wise Box Office: ${canonical}`)}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
            <a class="btn-secondary" href="/">Browse All Movies</a>
          </div>
        </div>
      </div>

      <section class="modal-section">
        <h2>Box Office Collection, Budget &amp; Day-Wise Breakdown</h2>
        <div class="bo-summary-grid">
          <div class="stat-box"><span>Budget</span><strong>${escHtml(budget)}</strong></div>
          <div class="stat-box"><span>India Net Total</span><strong>${escHtml(fmtCr(movie.boxOffice?.indiaNetCr))}</strong></div>
          <div class="stat-box"><span>Worldwide Gross</span><strong style="color:var(--gold)">${escHtml(ww)}</strong></div>
          <div class="stat-box"><span>Verdict</span><strong>${escHtml(movie.boxOffice?.verdict || "—")}</strong></div>
        </div>
        ${movie.boxOffice?.dayWiseNote ? `<p class="muted small">${escHtml(movie.boxOffice.dayWiseNote)}</p>` : ""}
        <table class="daywise-table">
          <thead><tr><th>Period / Day</th><th class="num">India Net (₹)</th><th>Note</th></tr></thead>
          <tbody>
            ${(movie.boxOffice?.dayWise || []).map((d) => `<tr><td><strong>${escHtml(d.label)}</strong></td><td class="num">${escHtml(fmtCr(d.indiaNetCr))}</td><td class="muted">${escHtml(d.note || "—")}</td></tr>`).join("")}
          </tbody>
        </table>
      </section>

      <section class="modal-section">
        <h2>Official Legal Platforms, Subscription Cost &amp; Links</h2>
        <div class="legal-links-grid">
          ${(movie.platforms || []).map((p) => `
            <a class="legal-link-card" href="${escHtml(p.url)}" target="_blank" rel="noopener noreferrer">
              <span class="legal-link-type">${escHtml(p.type)}</span>
              <strong>${escHtml(p.name)} ↗</strong>
              <span class="legal-link-cost">${escHtml(p.cost)}</span>
              ${p.availableFrom ? `<span class="muted small">Available from ${escHtml(p.availableFrom)}</span>` : ""}
            </a>`).join("")}
        </div>
      </section>

      ${related.length ? `
      <section class="modal-section">
        <h2>More ${escHtml(movie.language)} Movies</h2>
        <div class="related-grid">
          ${related.map((r) => `
            <a class="related-card" href="/movies/${encodeURIComponent(r.id)}">
              ${r.posterUrl ? `<img src="${escHtml(r.posterUrl)}" alt="${escHtml(r.title)} poster" referrerpolicy="no-referrer" />` : ""}
              <div>
                <strong>${escHtml(r.title)}</strong>
                <span class="muted small">${escHtml(r.releaseDate)} · ${escHtml(fmtCr(r.boxOffice?.indiaNetCr))}</span>
              </div>
            </a>`).join("")}
        </div>
      </section>` : ""}
    </article>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div><strong>Movie <span class="accent">Info</span></strong><p class="muted small">100% legal links only — no piracy. Box office figures are trade estimates.</p></div>
      <div class="footer-right"><a href="/" class="text-link">← Back to Movie Info Home</a><p class="small" style="margin-top:0.45rem;color:#e5e7eb">Developed by <strong class="accent">Nikhil Fumakiya</strong></p></div>
    </div>
  </footer>
</body>
</html>`;
}

// In-memory admin sessions (cleared on server restart)
const sessions = new Map();
const SESSION_COOKIE = "movieinfo_admin_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function loadOrInitAuth() {
  if (fs.existsSync(AUTH_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(AUTH_PATH, "utf8"));
    } catch {
      // fall through to re-init
    }
  }
  const initialPassword = process.env.ADMIN_PASSWORD || "admin123";
  const record = { ...hashPassword(initialPassword), isDefault: !process.env.ADMIN_PASSWORD };
  fs.writeFileSync(AUTH_PATH, JSON.stringify(record, null, 2) + "\n", "utf8");
  return record;
}

function verifyPassword(password, authRecord) {
  if (typeof password !== "string" || !authRecord?.salt || !authRecord?.hash) return false;
  const candidate = crypto.scryptSync(password, authRecord.salt, 64);
  const stored = Buffer.from(authRecord.hash, "hex");
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function parseCookies(cookieHeader = "") {
  const out = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function isAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie || "");
  const token = cookies[SESSION_COOKIE];
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt || expiresAt < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function isAllowedUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    return ALLOWED_DOMAINS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJsonFile(filePath, data) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, filePath);
}

function readBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function validateMoviePayload(movie) {
  const errors = [];
  if (!movie || typeof movie !== "object") return ["Movie object is required."];
  if (!movie.id || !/^[a-z0-9-]+$/.test(movie.id)) {
    errors.push("Movie id must use lowercase letters, numbers, and hyphens only.");
  }
  if (!movie.title || typeof movie.title !== "string") errors.push("Title is required.");
  if (!ALLOWED_LANGUAGES.has(movie.language)) {
    errors.push("Language must be Hindi, Gujarati, South, or Hollywood.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(movie.releaseDate || "")) {
    errors.push("Release date must be YYYY-MM-DD.");
  }
  if (!movie.boxOffice || typeof Number(movie.boxOffice.indiaNetCr) !== "number" || Number.isNaN(Number(movie.boxOffice.indiaNetCr))) {
    errors.push("Box office India Net (₹ Cr) must be a valid number.");
  }
  if (movie.posterUrl && !isAllowedUrl(movie.posterUrl)) {
    errors.push(`Poster URL must be HTTPS on an allowlisted domain: ${movie.posterUrl}`);
  }
  for (const p of movie.platforms || []) {
    if (!p.name || !p.cost || !p.url) {
      errors.push("Each platform entry requires name, cost, and URL.");
    } else if (!isAllowedUrl(p.url)) {
      errors.push(`Platform URL must be HTTPS on an allowlisted legal domain: ${p.url}`);
    }
  }
  return errors;
}

function validatePlatformPayload(platform) {
  const errors = [];
  if (!platform || typeof platform !== "object") return ["Platform object is required."];
  if (!platform.id || !/^[a-z0-9-]+$/.test(platform.id)) {
    errors.push("Platform id must use lowercase letters, numbers, and hyphens only.");
  }
  if (!platform.name) errors.push("Platform name is required.");
  if (!platform.officialUrl || !isAllowedUrl(platform.officialUrl)) {
    errors.push("Official URL must be HTTPS on an allowlisted legal domain.");
  }
  return errors;
}

function runNodeScript(scriptRelative, extraEnv = {}) {
  return new Promise((resolve) => {
    const scriptPath = path.join(__dirname, scriptRelative);
    execFile(
      process.execPath,
      [scriptPath],
      {
        cwd: __dirname,
        timeout: 45000,
        env: { ...process.env, ...extraEnv },
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? err.code || 1 : 0,
          output: [stdout, stderr].filter(Boolean).join("\n").trim(),
        });
      }
    );
  });
}

function requireAuth(req, res) {
  if (!isAuthenticated(req)) {
    sendJson(res, 401, { error: "Admin login required." });
    return false;
  }
  return true;
}

loadOrInitAuth();

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || "/", `http://localhost:${PORT}`);
  const method = req.method || "GET";
  let pathname = decodeURIComponent(reqUrl.pathname);

  try {
    // SEO Endpoints: robots.txt, dynamic sitemap.xml, category pages, SSR movie detail pages
    const baseUrl = getBaseUrl(req);
    if (pathname === "/robots.txt" && method === "GET") {
      const txt = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /admin",
        "Disallow: /api/admin/",
        `Sitemap: ${baseUrl}/sitemap.xml`,
        "",
      ].join("\n");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      return res.end(txt);
    }

    if (pathname === "/sitemap.xml" && method === "GET") {
      const data = readJsonFile(MOVIES_PATH);
      const lastmod = data.lastUpdated || new Date().toISOString().slice(0, 10);
      const urls = [
        `  <url><loc>${escHtml(baseUrl)}/</loc><lastmod>${escHtml(lastmod)}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
        ...Object.keys(CATEGORY_PAGES).map(
          (slug) => `  <url><loc>${escHtml(baseUrl)}/${slug}</loc><lastmod>${escHtml(lastmod)}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>`
        ),
        ...(data.movies || []).map(
          (m) => `  <url><loc>${escHtml(baseUrl)}/movies/${encodeURIComponent(m.id)}</loc><lastmod>${escHtml(m.addedAt || lastmod)}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
        ),
      ];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      return res.end(xml);
    }

    const catKey = pathname.replace(/^\/|\/$/g, "");
    if (CATEGORY_PAGES[catKey] && method === "GET") {
      const data = readJsonFile(MOVIES_PATH);
      const html = renderCategorySeoPage(catKey, data.movies || [], baseUrl);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      return res.end(html);
    }

    const seoMovieMatch = pathname.match(/^\/movies\/([a-z0-9-]+)\/?$/);
    if (seoMovieMatch && method === "GET") {
      const data = readJsonFile(MOVIES_PATH);
      const movie = (data.movies || []).find((m) => m.id === seoMovieMatch[1]);
      if (!movie) {
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
        return res.end("<h1>Movie not found</h1><p><a href='/'>Back to Movie Info</a></p>");
      }
      const html = renderMovieSeoPage(movie, data.movies || [], baseUrl);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      return res.end(html);
    }

    // Public APIs
    if (pathname === "/api/health" && method === "GET") {
      return sendJson(res, 200, { ok: true, service: "movie-info" });
    }
    if (pathname === "/api/movies" && method === "GET") {
      return sendJson(res, 200, readJsonFile(MOVIES_PATH));
    }
    if (pathname === "/api/platforms" && method === "GET") {
      return sendJson(res, 200, readJsonFile(PLATFORMS_PATH));
    }

    // Auth APIs
    if (pathname === "/api/admin/session" && method === "GET") {
      const auth = loadOrInitAuth();
      return sendJson(res, 200, {
        authenticated: isAuthenticated(req),
        isDefaultPassword: Boolean(auth.isDefault),
      });
    }
    if (pathname === "/api/admin/login" && method === "POST") {
      const body = await readBody(req);
      const auth = loadOrInitAuth();
      if (!verifyPassword(body.password, auth)) {
        return sendJson(res, 401, { error: "Incorrect admin password." });
      }
      const token = crypto.randomBytes(32).toString("hex");
      sessions.set(token, Date.now() + SESSION_TTL_MS);
      return sendJson(
        res,
        200,
        { ok: true, isDefaultPassword: Boolean(auth.isDefault) },
        {
          "Set-Cookie": `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`,
        }
      );
    }
    if (pathname === "/api/admin/logout" && method === "POST") {
      const cookies = parseCookies(req.headers.cookie || "");
      if (cookies[SESSION_COOKIE]) sessions.delete(cookies[SESSION_COOKIE]);
      return sendJson(
        res,
        200,
        { ok: true },
        { "Set-Cookie": `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` }
      );
    }
    if (pathname === "/api/admin/password" && method === "POST") {
      if (!requireAuth(req, res)) return;
      const body = await readBody(req);
      const auth = loadOrInitAuth();
      if (!verifyPassword(body.currentPassword, auth)) {
        return sendJson(res, 400, { error: "Current password is incorrect." });
      }
      if (typeof body.newPassword !== "string" || body.newPassword.length < 6) {
        return sendJson(res, 400, { error: "New password must be at least 6 characters." });
      }
      const next = { ...hashPassword(body.newPassword), isDefault: false };
      writeJsonFile(AUTH_PATH, next);
      return sendJson(res, 200, { ok: true });
    }

    // Admin Movie CRUD
    if (pathname === "/api/admin/movies" && method === "POST") {
      if (!requireAuth(req, res)) return;
      const movie = await readBody(req);
      const errors = validateMoviePayload(movie);
      if (errors.length) return sendJson(res, 400, { error: errors.join(" ") });

      const data = readJsonFile(MOVIES_PATH);
      if ((data.movies || []).some((m) => m.id === movie.id)) {
        return sendJson(res, 409, { error: `Movie ID "${movie.id}" already exists.` });
      }
      data.movies.push(movie);
      data.lastUpdated = new Date().toISOString().slice(0, 10);
      writeJsonFile(MOVIES_PATH, data);
      return sendJson(res, 201, { ok: true, movie, lastUpdated: data.lastUpdated });
    }

    const movieMatch = pathname.match(/^\/api\/admin\/movies\/([a-z0-9-]+)$/);
    if (movieMatch && method === "PUT") {
      if (!requireAuth(req, res)) return;
      const targetId = movieMatch[1];
      const movie = await readBody(req);
      movie.id = targetId;
      const errors = validateMoviePayload(movie);
      if (errors.length) return sendJson(res, 400, { error: errors.join(" ") });

      const data = readJsonFile(MOVIES_PATH);
      const idx = (data.movies || []).findIndex((m) => m.id === targetId);
      if (idx === -1) return sendJson(res, 404, { error: "Movie not found." });

      data.movies[idx] = movie;
      data.lastUpdated = new Date().toISOString().slice(0, 10);
      writeJsonFile(MOVIES_PATH, data);
      return sendJson(res, 200, { ok: true, movie, lastUpdated: data.lastUpdated });
    }

    if (movieMatch && method === "DELETE") {
      if (!requireAuth(req, res)) return;
      const targetId = movieMatch[1];
      const data = readJsonFile(MOVIES_PATH);
      const before = data.movies.length;
      data.movies = data.movies.filter((m) => m.id !== targetId);
      if (data.movies.length === before) return sendJson(res, 404, { error: "Movie not found." });

      data.lastUpdated = new Date().toISOString().slice(0, 10);
      writeJsonFile(MOVIES_PATH, data);
      return sendJson(res, 200, { ok: true, lastUpdated: data.lastUpdated });
    }

    // Admin Platform CRUD
    if (pathname === "/api/admin/platforms" && method === "POST") {
      if (!requireAuth(req, res)) return;
      const platform = await readBody(req);
      const errors = validatePlatformPayload(platform);
      if (errors.length) return sendJson(res, 400, { error: errors.join(" ") });

      const data = readJsonFile(PLATFORMS_PATH);
      if ((data.platforms || []).some((p) => p.id === platform.id)) {
        return sendJson(res, 409, { error: `Platform ID "${platform.id}" already exists.` });
      }
      data.platforms.push(platform);
      data.lastUpdated = new Date().toISOString().slice(0, 10);
      writeJsonFile(PLATFORMS_PATH, data);
      return sendJson(res, 201, { ok: true, platform, lastUpdated: data.lastUpdated });
    }

    const platformMatch = pathname.match(/^\/api\/admin\/platforms\/([a-z0-9-]+)$/);
    if (platformMatch && method === "PUT") {
      if (!requireAuth(req, res)) return;
      const targetId = platformMatch[1];
      const platform = await readBody(req);
      platform.id = targetId;
      const errors = validatePlatformPayload(platform);
      if (errors.length) return sendJson(res, 400, { error: errors.join(" ") });

      const data = readJsonFile(PLATFORMS_PATH);
      const idx = (data.platforms || []).findIndex((p) => p.id === targetId);
      if (idx === -1) return sendJson(res, 404, { error: "Platform not found." });

      data.platforms[idx] = platform;
      data.lastUpdated = new Date().toISOString().slice(0, 10);
      writeJsonFile(PLATFORMS_PATH, data);
      return sendJson(res, 200, { ok: true, platform, lastUpdated: data.lastUpdated });
    }

    if (platformMatch && method === "DELETE") {
      if (!requireAuth(req, res)) return;
      const targetId = platformMatch[1];
      const data = readJsonFile(PLATFORMS_PATH);
      const before = data.platforms.length;
      data.platforms = data.platforms.filter((p) => p.id !== targetId);
      if (data.platforms.length === before) return sendJson(res, 404, { error: "Platform not found." });

      data.lastUpdated = new Date().toISOString().slice(0, 10);
      writeJsonFile(PLATFORMS_PATH, data);
      return sendJson(res, 200, { ok: true, lastUpdated: data.lastUpdated });
    }

    // Admin Tools
    if (pathname === "/api/admin/update-log" && method === "GET") {
      if (!requireAuth(req, res)) return;
      if (!fs.existsSync(UPDATE_LOG_PATH)) {
        return sendJson(res, 200, { lastRun: null, schedule: "Daily at 9:00 AM IST", runs: [] });
      }
      return sendJson(res, 200, readJsonFile(UPDATE_LOG_PATH));
    }

    if (pathname === "/api/admin/validate" && method === "POST") {
      if (!requireAuth(req, res)) return;
      const result = await runNodeScript("scripts/validate-data.mjs");
      return sendJson(res, 200, result);
    }

    if (pathname === "/api/admin/sync-posters" && method === "POST") {
      if (!requireAuth(req, res)) return;
      const body = await readBody(req);
      if (body.provider === "tmdb") {
        if (!body.apiKey || typeof body.apiKey !== "string") {
          return sendJson(res, 400, { error: "TMDB API key is required." });
        }
        const result = await runNodeScript("scripts/sync-tmdb.mjs", { TMDB_API_KEY: body.apiKey.trim() });
        return sendJson(res, 200, result);
      }
      const result = await runNodeScript("scripts/sync-posters.mjs");
      return sendJson(res, 200, result);
    }

    // Block direct access to auth file
    if (pathname.includes(".admin-auth")) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    // Serve index.html with optional Google Search Console verification tag
    if (pathname === "/" || pathname === "/index.html") {
      let html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
      if (GOOGLE_SITE_VERIFICATION) {
        const tag = `<meta name="google-site-verification" content="${escHtml(GOOGLE_SITE_VERIFICATION)}" />\n`;
        html = html.replace("</head>", `  ${tag}</head>`);
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      return res.end(html);
    }

    // Route static files cleanly
    if (pathname === "/") pathname = "/index.html";
    if (pathname === "/admin" || pathname === "/admin/") pathname = "/admin.html";

    const resolved = path.resolve(__dirname, `.${pathname}`);
    if (!resolved.startsWith(__dirname)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    fs.readFile(resolved, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Cache-Control": [".json", ".js", ".css", ".html"].includes(ext) ? "no-cache" : "public, max-age=300",
      });
      res.end(data);
    });
  } catch (err) {
    console.error("Server error:", err);
    sendJson(res, 500, { error: err.message || "Internal server error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Movie Info (User UI)  → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  console.log(`Movie Info (Admin)    → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}/admin`);
});

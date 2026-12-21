const state = {
  movies: [],
  platforms: [],
  meta: {},
  filters: {
    lang: "All",
    search: "",
    status: "All",
    platform: "All",
    sort: "worldwide-desc",
  },
  posterCache: {},
};

const el = (id) => document.getElementById(id);

const escapeHtml = (str = "") =>
  String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const formatCr = (val) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
  const num = Number(val);
  if (num < 1) return `₹${(num * 100).toFixed(0)} L`;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
};

const formatWorldwide = (bo) => {
  if (!bo) return "—";
  if (bo.worldwideDisplay) return bo.worldwideDisplay;
  return formatCr(bo.worldwideGrossCr);
};

const formatDate = (iso) => {
  if (!iso) return "TBA";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

function getPrimaryWatchPlatform(movie) {
  return (
    movie.platforms.find((p) => p.type === "OTT" || p.type === "TVoD / Rent") ||
    movie.platforms.find((p) => p.type === "Theatres") ||
    movie.platforms[0]
  );
}

function getPosterUrl(movie) {
  return state.posterCache[movie.id] || movie.posterUrl || "";
}

async function init() {
  try {
    const [moviesRes, platformsRes] = await Promise.all([
      fetch("./data/movies.json"),
      fetch("./data/platforms.json"),
    ]);

    const moviesData = await moviesRes.json();
    const platformsData = await platformsRes.json();

    state.movies = moviesData.movies || [];
    state.meta = {
      lastUpdated: moviesData.lastUpdated,
      dataSources: moviesData.dataSources || [],
    };
    state.platforms = platformsData.platforms || [];

    el("lastUpdatedBadge").textContent = `Updated: ${formatDate(state.meta.lastUpdated)}`;
    el("pricingDisclaimer").textContent = platformsData.disclaimer || "";
    el("footerSources").textContent = `Tracked sources: ${state.meta.dataSources.join(" · ")}`;

    renderHeroSpotlight();
    renderStats();
    renderLeaderboard();
    renderPlatforms();
    renderCatalog();
    injectItemListSchema();
    wireEvents();
  } catch (err) {
    console.error("Failed to load catalog:", err);
    el("movieGrid").innerHTML = `
      <div class="empty-state">
        <h3>Could not load movie data</h3>
        <p class="muted">Please open this site via a local server (<code>node server.js</code>) rather than <code>file://</code>.</p>
      </div>`;
  }
}

function injectItemListSchema() {
  const existing = document.getElementById("dynamicItemListSchema");
  if (existing) existing.remove();
  const schema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Latest Movies on Movie Info (Hindi, Gujarati, South, Hollywood)",
    itemListElement: state.movies.map((m, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      url: `${window.location.origin}/movies/${encodeURIComponent(m.id)}`,
      name: `${m.title} (${m.year})`,
    })),
  };
  const s = document.createElement("script");
  s.id = "dynamicItemListSchema";
  s.type = "application/ld+json";
  s.textContent = JSON.stringify(schema);
  document.head.appendChild(s);
}

function renderHeroSpotlight() {
  const topMovie = [...state.movies].sort(
    (a, b) => (b.boxOffice?.worldwideGrossCr || 0) - (a.boxOffice?.worldwideGrossCr || 0)
  )[0];
  if (!topMovie) return;

  const photo = getPosterUrl(topMovie);
  const watch = getPrimaryWatchPlatform(topMovie);

  el("heroSpotlight").innerHTML = `
    <div class="spotlight-inner">
      <div class="spotlight-poster" style="background: ${escapeHtml(topMovie.posterTheme.gradient)}">
        ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(topMovie.title)} official poster" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}
        <span class="badge-lang">${escapeHtml(topMovie.language)}</span>
        <span style="font-size:2.3rem;text-align:center;position:relative;z-index:1;opacity:${photo ? 0 : 0.9}">${escapeHtml(topMovie.posterTheme.symbol)}</span>
        <span style="font-size:0.65rem;font-weight:700;letter-spacing:0.06em;position:relative;z-index:1">${escapeHtml(topMovie.year)}</span>
      </div>
      <div class="spotlight-meta">
        <span class="spotlight-label">#1 Worldwide Grosser Tracked</span>
        <h3>${escapeHtml(topMovie.title)}</h3>
        <p class="muted small" style="margin:0">${escapeHtml(topMovie.subLanguage)} · ${escapeHtml(formatDate(topMovie.releaseDate))} · ${escapeHtml(topMovie.runtime)}</p>
        <div class="spotlight-numbers">
          <div class="mini-stat">
            <span>Worldwide</span>
            <strong>${escapeHtml(formatWorldwide(topMovie.boxOffice))}</strong>
          </div>
          <div class="mini-stat">
            <span>India Net</span>
            <strong>${formatCr(topMovie.boxOffice.indiaNetCr)}</strong>
          </div>
          <div class="mini-stat">
            <span>Watch On</span>
            <strong>${escapeHtml(watch ? watch.name.replace(/\s*\(.*\)/, "") : "TBA")}</strong>
          </div>
        </div>
        <p class="small muted" style="margin:0.75rem 0 0">Click to inspect Day-wise collection &amp; legal pricing →</p>
      </div>
    </div>`;
  el("heroSpotlight").onclick = () => openMovieModal(topMovie.id);
}

function renderStats() {
  const totalWW = state.movies.reduce((s, m) => s + (m.boxOffice?.indiaNetCr || 0), 0);
  const hindi = state.movies.filter((m) => m.language === "Hindi").length;
  const gujarati = state.movies.filter((m) => m.language === "Gujarati").length;
  const south = state.movies.filter((m) => m.language === "South").length;
  const hollywood = state.movies.filter((m) => m.language === "Hollywood").length;

  el("statsStrip").innerHTML = `
    <div class="stat-box"><span>Total Tracked Movies</span><strong>${state.movies.length}</strong></div>
    <div class="stat-box"><span>Industries Covered</span><strong style="font-size:1.15rem">${hindi} HI · ${gujarati} GU · ${south} South · ${hollywood} HW</strong></div>
    <div class="stat-box"><span>Combined India Net</span><strong>${formatCr(totalWW)}</strong></div>
    <div class="stat-box"><span>Official OTT Platforms</span><strong>${state.platforms.length} Legal Guides</strong></div>`;
}

function getFilteredMovies() {
  const { lang, search, status, platform, sort } = state.filters;
  const q = search.trim().toLowerCase();

  let list = state.movies.filter((m) => {
    if (lang !== "All" && m.language !== lang) return false;
    if (status !== "All" && m.status !== status) return false;
    if (platform !== "All" && !m.platforms.some((p) => p.name.toLowerCase().includes(platform.toLowerCase()))) {
      return false;
    }
    if (q) {
      const hay = [
        m.title,
        m.language,
        m.subLanguage,
        m.director,
        ...(m.cast || []),
        ...(m.genre || []),
        ...m.platforms.map((p) => p.name),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list = [...list].sort((a, b) => {
    switch (sort) {
      case "date-desc":
        return (b.releaseDate || "").localeCompare(a.releaseDate || "");
      case "india-desc":
        return (b.boxOffice?.indiaNetCr || 0) - (a.boxOffice?.indiaNetCr || 0);
      case "rating-desc":
        return (b.rating?.imdb || 0) - (a.rating?.imdb || 0);
      case "title-asc":
        return a.title.localeCompare(b.title);
      case "worldwide-desc":
      default:
        return (b.boxOffice?.worldwideGrossCr || 0) - (a.boxOffice?.worldwideGrossCr || 0);
    }
  });

  return list;
}

function renderCatalog() {
  const movies = getFilteredMovies();
  const hasFilters =
    state.filters.lang !== "All" ||
    state.filters.status !== "All" ||
    state.filters.platform !== "All" ||
    state.filters.search.trim() !== "";

  el("resultCount").textContent = `Showing ${movies.length} of ${state.movies.length} legal movie listings`;
  el("resetFiltersBtn").hidden = !hasFilters;

  if (!movies.length) {
    el("movieGrid").innerHTML = `
      <div class="empty-state">
        <h3>No matching movies found</h3>
        <p class="muted">Try clearing your search term or switching to All Languages.</p>
      </div>`;
    return;
  }

  el("movieGrid").innerHTML = movies
    .map((m) => {
      const photo = getPosterUrl(m);
      const primary = getPrimaryWatchPlatform(m);
      const trailer = m.platforms.find((p) => p.type === "Trailer");
      const imdb = m.platforms.find((p) => p.type === "Rating");
      const statusCls = m.status === "In Theatres" ? "theatres" : "ott";
      const ratingText = m.rating?.imdb ? `★ ${m.rating.imdb.toFixed(1)}` : "★ Buzz / TBA";

      return `
        <article class="movie-card" data-movie-id="${escapeHtml(m.id)}" tabindex="0" aria-label="View details for ${escapeHtml(m.title)}">
          <div class="poster-art ${photo ? "has-photo" : ""}" style="background: ${escapeHtml(m.posterTheme.gradient)}">
            ${photo ? `<img class="poster-photo" src="${escapeHtml(photo)}" alt="${escapeHtml(m.title)} poster" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.remove('has-photo');this.remove();" />` : ""}
            <div class="poster-top">
              <span class="badge-lang">${escapeHtml(m.language)}</span>
              <span class="badge-status ${statusCls}">${m.status === "In Theatres" ? "Theatres" : "OTT"}</span>
            </div>
            <div class="poster-symbol" aria-hidden="true">${escapeHtml(m.posterTheme.symbol)}</div>
            <div class="poster-bottom">
              <div class="poster-tagline">${escapeHtml(m.posterTheme.tagline)}</div>
              <div class="poster-title">${escapeHtml(m.title)}</div>
              <div class="poster-sub">${escapeHtml(m.subLanguage)} · ${escapeHtml(m.genre.slice(0, 2).join(" / "))}</div>
            </div>
          </div>

          <div class="card-body">
            <div class="card-meta-row">
              <span>${escapeHtml(formatDate(m.releaseDate))}</span>
              <span class="rating-chip">${ratingText}</span>
            </div>

            <div class="card-bo">
              <div class="bo-pill full">
                <span>Budget</span>
                <strong style="color:#cbd5e1;font-size:0.84rem">${escapeHtml(m.boxOffice.budget || "Not Disclosed")}</strong>
              </div>
              <div class="bo-pill">
                <span>India Net</span>
                <strong>${formatCr(m.boxOffice.indiaNetCr)}</strong>
              </div>
              <div class="bo-pill">
                <span>Worldwide</span>
                <strong>${escapeHtml(formatWorldwide(m.boxOffice))}</strong>
              </div>
            </div>

            ${
              primary
                ? `<div class="card-platform">
                     <strong>${escapeHtml(primary.name)}</strong>
                     <span>${escapeHtml(primary.cost)}</span>
                   </div>`
                : ""
            }

            <div class="card-actions" onclick="event.stopPropagation()">
              ${primary ? `<a class="chip-link primary" href="${escapeHtml(primary.url)}" target="_blank" rel="noopener noreferrer">${m.status === "In Theatres" ? "Book Tickets" : "Watch Legal"}</a>` : ""}
              ${trailer ? `<a class="chip-link" href="${escapeHtml(trailer.url)}" target="_blank" rel="noopener noreferrer">Trailer</a>` : ""}
              ${imdb ? `<a class="chip-link" href="${escapeHtml(imdb.url)}" target="_blank" rel="noopener noreferrer">IMDb</a>` : ""}
            </div>
          </div>
        </article>`;
    })
    .join("");

  document.querySelectorAll(".movie-card").forEach((card) => {
    card.addEventListener("click", () => openMovieModal(card.dataset.movieId));
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMovieModal(card.dataset.movieId);
      }
    });
  });
}

function renderLeaderboard() {
  const sorted = [...state.movies].sort(
    (a, b) => (b.boxOffice?.worldwideGrossCr || 0) - (a.boxOffice?.worldwideGrossCr || 0)
  );
  el("leaderboardBody").innerHTML = sorted
    .map((m, idx) => {
      const watch = getPrimaryWatchPlatform(m);
      const photo = getPosterUrl(m);
      return `
        <tr data-movie-id="${escapeHtml(m.id)}">
          <td>${idx + 1}</td>
          <td>
            <div class="lb-movie-cell">
              <div class="lb-poster" style="background:${escapeHtml(m.posterTheme.gradient)}">
                <span aria-hidden="true">${escapeHtml(m.posterTheme.symbol)}</span>
                ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(m.title)} poster" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}
              </div>
              <div>
                <strong>${escapeHtml(m.title)}</strong><br />
                <span class="muted small">${escapeHtml(m.director)}</span>
              </div>
            </div>
          </td>
          <td>${escapeHtml(m.subLanguage)}</td>
          <td>${escapeHtml(formatDate(m.releaseDate))}</td>
          <td class="num muted">${escapeHtml(m.boxOffice.budget || "—")}</td>
          <td class="num"><strong>${formatCr(m.boxOffice.indiaNetCr)}</strong></td>
          <td class="num" style="color:var(--gold)"><strong>${escapeHtml(formatWorldwide(m.boxOffice))}</strong></td>
          <td><span class="verdict-pill">${escapeHtml(m.boxOffice.verdict)}</span></td>
          <td>${watch ? `<a href="${escapeHtml(watch.url)}" target="_blank" rel="noopener noreferrer" class="text-link" onclick="event.stopPropagation()">${escapeHtml(watch.name.replace(/\s*\(.*\)/, ""))}</a>` : "—"}</td>
        </tr>`;
    })
    .join("");

  el("leaderboardBody").querySelectorAll("tr").forEach((row) => {
    row.addEventListener("click", () => openMovieModal(row.dataset.movieId));
  });
}

function renderPlatforms() {
  el("platformGrid").innerHTML = state.platforms
    .map(
      (p) => `
      <article class="platform-card" style="--plat-accent:${escapeHtml(p.accent)}">
        <div class="platform-head">
          <div>
            <h3>${escapeHtml(p.name)}</h3>
            <span class="muted small">${escapeHtml(p.category)}</span>
          </div>
          <span class="platform-price-badge">${escapeHtml(p.startingPrice)}</span>
        </div>
        <ul class="tier-list">
          ${p.plans
            .map(
              (tier) => `
            <li>
              <div class="tier-top"><span>${escapeHtml(tier.tier)}</span><span>${escapeHtml(tier.price)}</span></div>
              <div class="tier-detail">${escapeHtml(tier.details)}</div>
            </li>`
            )
            .join("")}
        </ul>
        <p class="muted small" style="margin:0">${escapeHtml(p.rentBuy)}</p>
        <div style="margin-top:auto;padding-top:0.3rem">
          <a class="chip-link primary" href="${escapeHtml(p.officialUrl)}" target="_blank" rel="noopener noreferrer">Open Official Site ↗</a>
        </div>
      </article>`
    )
    .join("");
}

function openMovieModal(movieId) {
  const m = state.movies.find((item) => item.id === movieId);
  if (!m) return;

  const photo = getPosterUrl(m);
  const dayWise = m.boxOffice.dayWise || [];
  const maxVal = Math.max(...dayWise.map((d) => Number(d.indiaNetCr) || 0), 1);

  el("modalContent").innerHTML = `
    <div class="modal-hero">
      <div class="modal-poster" style="background: ${escapeHtml(m.posterTheme.gradient)}">
        ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(m.title)} poster" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}
        <span class="badge-lang" style="position:relative;z-index:1;align-self:flex-start">${escapeHtml(m.language)}</span>
        <span style="font-size:3.4rem;text-align:center;position:relative;z-index:1;opacity:${photo ? 0 : 0.9}">${escapeHtml(m.posterTheme.symbol)}</span>
        <span style="font-size:0.72rem;font-weight:700;position:relative;z-index:1">${escapeHtml(m.posterTheme.tagline)}</span>
      </div>
      <div>
        <div class="pill-row" style="margin-bottom:0.5rem">
          <span class="update-pill">${escapeHtml(m.status)}</span>
          <span class="legal-pill">${escapeHtml(m.rating.imdbLabel)}</span>
        </div>
        <h2 id="modalTitle" style="font-size:1.95rem;margin-bottom:0.3rem">${escapeHtml(m.title)}</h2>
        <p class="muted small" style="margin:0 0 0.85rem">
          ${escapeHtml(m.subLanguage)} · Released ${escapeHtml(formatDate(m.releaseDate))} · ${escapeHtml(m.runtime)} · Dir. ${escapeHtml(m.director)}
        </p>
        <p style="margin:0;color:#e5e7eb">${escapeHtml(m.synopsis)}</p>
        <div class="cast-row">
          ${(m.cast || []).map((c) => `<span class="cast-pill">${escapeHtml(c)}</span>`).join("")}
        </div>
        <div class="share-row">
          <a class="btn-primary" href="https://wa.me/?text=${encodeURIComponent(`${m.title} (${m.year}) — Budget: ${m.boxOffice.budget || "TBA"}, Worldwide: ${formatWorldwide(m.boxOffice)}, Legal OTT & Day-wise Collection: ${window.location.origin}/movies/${encodeURIComponent(m.id)}`)}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
          <a class="btn-secondary" href="/movies/${encodeURIComponent(m.id)}">Full SEO Page ↗</a>
          <button class="btn-ghost" type="button" onclick="navigator.clipboard?.writeText('${window.location.origin}/movies/${encodeURIComponent(m.id)}');this.textContent='Copied Link ✓';setTimeout(()=>this.textContent='Copy Link',2000)">Copy Link</button>
        </div>
      </div>
    </div>

    <div class="modal-section">
      <h3>Box Office Collection &amp; Day-Wise Breakdown</h3>
      <div class="bo-summary-grid">
        <div class="stat-box"><span>Budget</span><strong style="font-size:1rem">${escapeHtml(m.boxOffice.budget || "Not Disclosed")}</strong></div>
        <div class="stat-box"><span>India Net Total</span><strong>${formatCr(m.boxOffice.indiaNetCr)}</strong></div>
        <div class="stat-box"><span>Worldwide Gross</span><strong style="color:var(--gold);font-size:1.15rem">${escapeHtml(formatWorldwide(m.boxOffice))}</strong></div>
        <div class="stat-box"><span>Verdict</span><strong style="font-size:1rem">${escapeHtml(m.boxOffice.verdict)}</strong></div>
        <div class="stat-box"><span>Tracking Source</span><strong style="font-size:0.9rem">${escapeHtml(m.boxOffice.source)}</strong></div>
      </div>

      ${m.boxOffice.dayWiseNote ? `<p class="muted small" style="margin:0 0 0.85rem">ℹ ${escapeHtml(m.boxOffice.dayWiseNote)}</p>` : ""}

      <div class="chart-wrap">
        <div class="legend-row">
          <span><i class="legend-dot" style="background:linear-gradient(90deg,var(--crimson),var(--gold))"></i>Single-Day India Net</span>
          <span><i class="legend-dot" style="background:linear-gradient(90deg,#0d9488,#38bdf8)"></i>Cumulative / Period Total</span>
        </div>
        <div class="daywise-bars">
          ${dayWise
            .map((d) => {
              const pct = Math.max(2, ((Number(d.indiaNetCr) || 0) / maxVal) * 100);
              return `
                <div class="bar-row">
                  <span>${escapeHtml(d.label)}</span>
                  <div class="bar-track" title="${escapeHtml(d.note || "")}">
                    <div class="bar-fill ${d.isAggregate ? "aggregate" : ""}" style="width:${pct.toFixed(1)}%"></div>
                  </div>
                  <strong class="num">${formatCr(d.indiaNetCr)}</strong>
                </div>`;
            })
            .join("")}
        </div>
      </div>

      <table class="daywise-table">
        <thead>
          <tr><th>Period / Day</th><th class="num">Collection (₹)</th><th>Note</th></tr>
        </thead>
        <tbody>
          ${dayWise
            .map(
              (d) => `
            <tr>
              <td><strong>${escapeHtml(d.label)}</strong></td>
              <td class="num">${formatCr(d.indiaNetCr)}</td>
              <td class="muted">${escapeHtml(d.note || "—")}</td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>

    <div class="modal-section">
      <h3>Official Legal Platforms, Cost &amp; Links</h3>
      <div class="legal-links-grid">
        ${m.platforms
          .map(
            (p) => `
          <a class="legal-link-card" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">
            <span class="legal-link-type">${escapeHtml(p.type)}</span>
            <strong>${escapeHtml(p.name)} ↗</strong>
            <span class="legal-link-cost">${escapeHtml(p.cost)}</span>
            ${p.availableFrom ? `<span class="muted small">Available from ${escapeHtml(formatDate(p.availableFrom))}</span>` : ""}
          </a>`
          )
          .join("")}
      </div>
    </div>
  `;

  el("movieModal").hidden = false;
  document.body.style.overflow = "hidden";
}

function closeMovieModal() {
  el("movieModal").hidden = true;
  document.body.style.overflow = "";
}

function wireEvents() {
  document.querySelectorAll(".lang-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".lang-tab").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      state.filters.lang = btn.dataset.lang;
      renderCatalog();
    });
  });

  el("searchInput").addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    renderCatalog();
  });

  el("statusFilter").addEventListener("change", (e) => {
    state.filters.status = e.target.value;
    renderCatalog();
  });

  el("platformFilter").addEventListener("change", (e) => {
    state.filters.platform = e.target.value;
    renderCatalog();
  });

  el("sortSelect").addEventListener("change", (e) => {
    state.filters.sort = e.target.value;
    renderCatalog();
  });

  el("resetFiltersBtn").addEventListener("click", () => {
    state.filters = { lang: "All", search: "", status: "All", platform: "All", sort: "worldwide-desc" };
    el("searchInput").value = "";
    el("statusFilter").value = "All";
    el("platformFilter").value = "All";
    el("sortSelect").value = "worldwide-desc";
    document.querySelectorAll(".lang-tab").forEach((b, i) => {
      b.classList.toggle("active", i === 0);
      b.setAttribute("aria-selected", i === 0 ? "true" : "false");
    });
    renderCatalog();
  });

  el("closeModalBtn").addEventListener("click", closeMovieModal);
  el("movieModal").addEventListener("click", (e) => {
    if (e.target === el("movieModal")) closeMovieModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el("movieModal").hidden) {
      closeMovieModal();
    }
  });
}

init();

const state = {
  movies: [],
  platforms: [],
  updateLog: { runs: [] },
  lastUpdated: "",
  editingMovieId: null,
  editingPlatformId: null,
};

const el = (id) => document.getElementById(id);

const esc = (s = "") =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const formatCr = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  if (n < 1 && n > 0) return `₹${(n * 100).toFixed(0)} L`;
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
};

function showToast(msg, isError = false) {
  const banner = el("toastBanner");
  banner.textContent = msg;
  banner.classList.toggle("error", isError);
  banner.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => (banner.hidden = true), 4200);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== "/api/admin/login") {
    showLogin(true);
    throw new Error(data.error || "Session expired. Please log in again.");
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function showLogin(isDefaultPassword = false) {
  el("loginView").hidden = false;
  el("adminApp").hidden = true;
  el("defaultPassHint").hidden = !isDefaultPassword;
}

async function showApp() {
  el("loginView").hidden = true;
  el("adminApp").hidden = false;
  await loadData();
}

async function loadData() {
  const [mData, pData, uData] = await Promise.all([
    api("/api/movies"),
    api("/api/platforms"),
    api("/api/admin/update-log").catch(() => ({ runs: [] })),
  ]);
  state.movies = mData.movies || [];
  state.lastUpdated = mData.lastUpdated || "";
  state.platforms = pData.platforms || [];
  state.updateLog = uData || { runs: [] };
  el("adminUpdatedMeta").textContent = `Last updated: ${state.lastUpdated} · ${state.movies.length} movies · ${state.platforms.length} platforms`;
  renderSummary();
  renderMoviesTable();
  renderUpdateLog();
  renderPlatformsGrid();
}

function renderSummary() {
  const hi = state.movies.filter((m) => m.language === "Hindi").length;
  const gu = state.movies.filter((m) => m.language === "Gujarati").length;
  const so = state.movies.filter((m) => m.language === "South").length;
  const hw = state.movies.filter((m) => m.language === "Hollywood").length;
  const inTheatres = state.movies.filter((m) => m.status === "In Theatres").length;
  const autoCount = state.movies.filter((m) => m.addedBy === "auto").length;
  el("autoTabBadge").textContent = String(
    (state.updateLog.runs?.[0]?.addedMovies || []).length || autoCount
  );

  el("adminSummary").innerHTML = `
    <div class="summary-box"><span>Total Movies</span><strong>${state.movies.length}</strong></div>
    <div class="summary-box"><span>Industries</span><strong style="font-size:1rem">${hi} HI · ${gu} GU · ${so} South · ${hw} HW</strong></div>
    <div class="summary-box"><span>In Theatres Now</span><strong style="color:#fda4af">${inTheatres}</strong></div>
    <div class="summary-box"><span>Auto-Added Movies</span><strong style="color:var(--gold)">${autoCount}</strong></div>
  `;
}

function renderUpdateLog() {
  const runs = state.updateLog.runs || [];
  el("autoScheduleMeta").textContent = state.updateLog.schedule || "Daily · 9:00 AM IST";

  if (!runs.length) {
    el("updateLogList").innerHTML = `<div class="run-card"><p class="muted" style="margin:0">No automatic discovery runs logged yet.</p></div>`;
    return;
  }

  el("updateLogList").innerHTML = runs
    .map(
      (r) => `
      <div class="run-card">
        <div class="run-head">
          <div>
            <strong>${esc(r.source || "Auto-Update Run")}</strong>
            <span class="muted small" style="margin-left:0.5rem">${esc(r.date || "")}</span>
          </div>
          <span class="status-pill">${esc(r.validation || "Completed")}</span>
        </div>
        <p class="muted small" style="margin:0 0 0.7rem">${esc(r.summary || "")}</p>
        ${
          (r.addedMovies || []).length
            ? `<strong class="small" style="color:var(--gold)">Newly Added Movies (${r.addedMovies.length})</strong>
               <div class="run-sublist">
                 ${r.addedMovies
                   .map(
                     (am) => `
                   <div class="added-chip">
                     <div>
                       <strong>${esc(am.title)}</strong><br />
                       <span class="muted small">${esc(am.language)} · ${esc(am.releaseDate || "")} · ${esc(am.status || "")}</span>
                     </div>
                     <button class="btn-ghost btn-sm" type="button" data-edit-movie="${esc(am.id)}">Edit</button>
                   </div>`
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${
          (r.updatedMovies || []).length
            ? `<strong class="small" style="color:#5eead4">Updated Entries (${r.updatedMovies.length})</strong>
               <ul class="muted small" style="margin:0.4rem 0 0;padding-left:1.1rem">
                 ${r.updatedMovies.map((u) => `<li><strong>${esc(u.title)}</strong>: ${esc(u.change)}</li>`).join("")}
               </ul>`
            : ""
        }
      </div>`
    )
    .join("");

  el("updateLogList").querySelectorAll("[data-edit-movie]").forEach((b) =>
    b.addEventListener("click", () => {
      if (state.movies.some((m) => m.id === b.dataset.editMovie)) {
        openMovieEditor(b.dataset.editMovie);
      } else {
        showToast("This movie is no longer in movies.json.", true);
      }
    })
  );
}

function renderMoviesTable() {
  const q = el("adminSearch").value.trim().toLowerCase();
  const lang = el("adminLangFilter").value;
  const statusF = el("adminStatusFilter").value;

  const list = state.movies
    .filter((m) => {
      if (lang !== "All" && m.language !== lang) return false;
      if (statusF === "Auto-Added" && m.addedBy !== "auto") return false;
      if (statusF !== "All" && statusF !== "Auto-Added" && m.status !== statusF) return false;
      if (q) {
        const hay = `${m.title} ${m.id} ${m.director || ""} ${m.subLanguage || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.releaseDate || "").localeCompare(a.releaseDate || ""));

  el("adminMoviesBody").innerHTML = list
    .map((m) => {
      const ww = m.boxOffice?.worldwideDisplay || formatCr(m.boxOffice?.worldwideGrossCr);
      const dayCount = (m.boxOffice?.dayWise || []).length;
      return `
        <tr>
          <td>
            <div class="row-movie">
              <div class="row-poster" style="background:${esc(m.posterTheme?.gradient || "#222")}">
                <span>${esc(m.posterTheme?.symbol || "★")}</span>
                ${m.posterUrl ? `<img src="${esc(m.posterUrl)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}
              </div>
              <div>
                <strong>${esc(m.title)}</strong>${m.addedBy === "auto" ? `<span class="auto-tag">AUTO</span>` : ""}<br />
                <span class="muted small">${esc(m.id)}</span>
              </div>
            </div>
          </td>
          <td>${esc(m.language)}</td>
          <td style="white-space:nowrap">${esc(m.releaseDate)}</td>
          <td><span class="status-pill ${m.status === "In Theatres" ? "theatres" : ""}">${esc(m.status)}</span></td>
          <td class="num">${formatCr(m.boxOffice?.indiaNetCr)}</td>
          <td class="num" style="color:var(--gold)">${esc(ww)}</td>
          <td class="num">${dayCount}</td>
          <td style="text-align:right;white-space:nowrap">
            <button class="btn-ghost btn-sm" data-edit-movie="${esc(m.id)}" type="button">Edit</button>
            <button class="btn-danger btn-sm" data-delete-movie="${esc(m.id)}" type="button">Delete</button>
          </td>
        </tr>`;
    })
    .join("");

  el("adminMoviesBody").querySelectorAll("[data-edit-movie]").forEach((b) =>
    b.addEventListener("click", () => openMovieEditor(b.dataset.editMovie))
  );
  el("adminMoviesBody").querySelectorAll("[data-delete-movie]").forEach((b) =>
    b.addEventListener("click", () => deleteMovie(b.dataset.deleteMovie))
  );
}

function renderPlatformsGrid() {
  el("adminPlatformsGrid").innerHTML = state.platforms
    .map(
      (p) => `
      <div class="plat-card" style="--plat-accent:${esc(p.accent || "#f5b942")}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem">
          <div>
            <h3>${esc(p.name)}</h3>
            <span class="muted small">${esc(p.category || "")}</span>
          </div>
          <span class="status-pill">${esc(p.startingPrice || "")}</span>
        </div>
        <p class="muted small" style="margin:0">${(p.plans || []).length} pricing tier(s) · ${esc((p.languages || []).join(", "))}</p>
        <div style="display:flex;gap:0.45rem;margin-top:auto;padding-top:0.5rem">
          <button class="btn-ghost btn-sm" data-edit-plat="${esc(p.id)}" type="button">Edit</button>
          <button class="btn-danger btn-sm" data-del-plat="${esc(p.id)}" type="button">Delete</button>
        </div>
      </div>`
    )
    .join("");

  el("adminPlatformsGrid").querySelectorAll("[data-edit-plat]").forEach((b) =>
    b.addEventListener("click", () => openPlatformEditor(b.dataset.editPlat))
  );
  el("adminPlatformsGrid").querySelectorAll("[data-del-plat]").forEach((b) =>
    b.addEventListener("click", () => deletePlatform(b.dataset.delPlat))
  );
}

// Dynamic Row Helpers
function addDayWiseRow(d = { day: 1, label: "", indiaNetCr: "", note: "", isAggregate: false }) {
  const row = document.createElement("div");
  row.className = "dyn-row dyn-day-row";
  row.innerHTML = `
    <input class="text-input d-day" type="number" placeholder="Day" value="${esc(d.day ?? "")}" />
    <input class="text-input d-label" placeholder="e.g. Day 1 (Fri)" value="${esc(d.label || "")}" />
    <input class="text-input d-net" type="number" step="0.01" placeholder="₹ Cr" value="${esc(d.indiaNetCr ?? "")}" />
    <input class="text-input d-note" placeholder="Note" value="${esc(d.note || "")}" />
    <label class="chk-wrap"><input class="d-agg" type="checkbox" ${d.isAggregate ? "checked" : ""} /> Total</label>
    <button type="button" class="btn-danger btn-sm" onclick="this.parentElement.remove()">✕</button>
  `;
  el("dayWiseEditorRows").appendChild(row);
}

function addMoviePlatformRow(p = { name: "", type: "OTT", cost: "", url: "", availableFrom: "" }) {
  const row = document.createElement("div");
  row.className = "dyn-row dyn-link-row";
  const types = ["OTT", "TVoD / Rent", "Theatres", "Trailer", "Rating", "Box Office"];
  row.innerHTML = `
    <input class="text-input l-name" placeholder="Platform Name" value="${esc(p.name || "")}" />
    <select class="text-input l-type">${types.map((t) => `<option value="${t}" ${p.type === t ? "selected" : ""}>${t}</option>`).join("")}</select>
    <input class="text-input l-cost" placeholder="Cost (e.g. ₹149/mo)" value="${esc(p.cost || "")}" />
    <input class="text-input l-url" placeholder="https://..." value="${esc(p.url || "")}" />
    <input class="text-input l-date" type="date" value="${esc(p.availableFrom || "")}" />
    <button type="button" class="btn-danger btn-sm" onclick="this.parentElement.remove()">✕</button>
  `;
  el("moviePlatformsEditorRows").appendChild(row);
}

function addTierRow(t = { tier: "", price: "", details: "" }) {
  const row = document.createElement("div");
  row.className = "dyn-row dyn-tier-row";
  row.innerHTML = `
    <input class="text-input t-tier" placeholder="Tier (e.g. Mobile)" value="${esc(t.tier || "")}" />
    <input class="text-input t-price" placeholder="Price (e.g. ₹149 / mo)" value="${esc(t.price || "")}" />
    <input class="text-input t-details" placeholder="Details" value="${esc(t.details || "")}" />
    <button type="button" class="btn-danger btn-sm" onclick="this.parentElement.remove()">✕</button>
  `;
  el("platformTiersEditorRows").appendChild(row);
}

function updatePosterPreview() {
  const url = el("mPosterUrl").value.trim();
  const box = el("mPosterPreview");
  const grad = el("mGradient").value.trim() || "#151824";
  box.style.background = grad;
  if (url) {
    box.innerHTML = `<img src="${esc(url)}" alt="Poster preview" referrerpolicy="no-referrer" onerror="this.parentElement.innerHTML='<span>Invalid URL</span>'" />`;
  } else {
    box.innerHTML = `<span style="font-size:2.4rem">${esc(el("mSymbol").value || "★")}</span>`;
  }
}

function openMovieEditor(movieId = null) {
  state.editingMovieId = movieId;
  const m = movieId ? state.movies.find((x) => x.id === movieId) : null;

  el("movieEditorTitle").textContent = m ? `Edit: ${m.title}` : "Add New Movie";
  el("mId").readOnly = Boolean(m);
  el("mId").value = m?.id || "";
  el("mTitle").value = m?.title || "";
  el("mLanguage").value = m?.language || "Hindi";
  el("mSubLanguage").value = m?.subLanguage || "";
  el("mYear").value = m?.year || new Date().getFullYear();
  el("mReleaseDate").value = m?.releaseDate || new Date().toISOString().slice(0, 10);
  el("mStatus").value = m?.status || "In Theatres";
  el("mRuntime").value = m?.runtime || "";
  el("mDirector").value = m?.director || "";
  el("mGenres").value = (m?.genre || []).join(", ");
  el("mCast").value = (m?.cast || []).join(", ");
  el("mSynopsis").value = m?.synopsis || "";
  el("mPosterUrl").value = m?.posterUrl || "";
  el("mImdb").value = m?.rating?.imdb ?? "";
  el("mImdbLabel").value = m?.rating?.imdbLabel || "";
  el("mRatingVerdict").value = m?.rating?.verdict || "";
  el("mTagline").value = m?.posterTheme?.tagline || "";
  el("mSymbol").value = m?.posterTheme?.symbol || "★";
  el("mAccent").value = m?.posterTheme?.accent || "#f5b942";
  el("mGradient").value = m?.posterTheme?.gradient || "linear-gradient(155deg, #111827 0%, #374151 50%, #b45309 100%)";
  el("boIndiaNet").value = m?.boxOffice?.indiaNetCr ?? 0;
  el("boWorldwide").value = m?.boxOffice?.worldwideGrossCr ?? "";
  el("boWorldwideDisplay").value = m?.boxOffice?.worldwideDisplay || "";
  el("boVerdict").value = m?.boxOffice?.verdict || "";
  el("boSource").value = m?.boxOffice?.source || "Sacnilk Trade Tracking";
  el("boBudget").value = m?.boxOffice?.budget || "";
  el("boDayNote").value = m?.boxOffice?.dayWiseNote || "";

  el("dayWiseEditorRows").innerHTML = "";
  (m?.boxOffice?.dayWise || []).forEach(addDayWiseRow);

  el("moviePlatformsEditorRows").innerHTML = "";
  (m?.platforms || []).forEach(addMoviePlatformRow);
  if (!m) {
    addMoviePlatformRow({ name: "YouTube Official Trailer", type: "Trailer", cost: "Free (Official)", url: "https://www.youtube.com/results?search_query=" });
    addMoviePlatformRow({ name: "IMDb Page", type: "Rating", cost: "Free", url: "https://www.imdb.com/find/?q=" });
  }

  updatePosterPreview();
  el("movieEditorModal").hidden = false;
}

async function saveMovie(e) {
  e.preventDefault();
  const dayWise = [...el("dayWiseEditorRows").querySelectorAll(".dyn-day-row")]
    .map((r) => ({
      day: Number(r.querySelector(".d-day").value) || 0,
      label: r.querySelector(".d-label").value.trim(),
      indiaNetCr: Number(r.querySelector(".d-net").value),
      note: r.querySelector(".d-note").value.trim(),
      ...(r.querySelector(".d-agg").checked ? { isAggregate: true } : {}),
    }))
    .filter((d) => d.label && !Number.isNaN(d.indiaNetCr));

  const platforms = [...el("moviePlatformsEditorRows").querySelectorAll(".dyn-link-row")]
    .map((r) => {
      const avail = r.querySelector(".l-date").value;
      return {
        name: r.querySelector(".l-name").value.trim(),
        type: r.querySelector(".l-type").value,
        cost: r.querySelector(".l-cost").value.trim(),
        url: r.querySelector(".l-url").value.trim(),
        ...(avail ? { availableFrom: avail } : {}),
      };
    })
    .filter((p) => p.name && p.url);

  const imdbVal = el("mImdb").value.trim();
  const wwVal = el("boWorldwide").value.trim();

  const payload = {
    id: el("mId").value.trim(),
    title: el("mTitle").value.trim(),
    language: el("mLanguage").value,
    subLanguage: el("mSubLanguage").value.trim() || el("mLanguage").value,
    year: Number(el("mYear").value),
    releaseDate: el("mReleaseDate").value,
    status: el("mStatus").value,
    genre: el("mGenres").value.split(",").map((s) => s.trim()).filter(Boolean),
    runtime: el("mRuntime").value.trim(),
    director: el("mDirector").value.trim(),
    cast: el("mCast").value.split(",").map((s) => s.trim()).filter(Boolean),
    synopsis: el("mSynopsis").value.trim(),
    rating: {
      imdb: imdbVal === "" ? null : Number(imdbVal),
      imdbLabel: el("mImdbLabel").value.trim() || "Verify on IMDb",
      verdict: el("mRatingVerdict").value.trim() || "",
    },
    posterTheme: {
      gradient: el("mGradient").value.trim(),
      accent: el("mAccent").value,
      symbol: el("mSymbol").value.trim() || "★",
      tagline: el("mTagline").value.trim() || "",
    },
    posterUrl: el("mPosterUrl").value.trim(),
    boxOffice: {
      indiaNetCr: Number(el("boIndiaNet").value) || 0,
      worldwideGrossCr: wwVal === "" ? null : Number(wwVal),
      ...(el("boWorldwideDisplay").value.trim() ? { worldwideDisplay: el("boWorldwideDisplay").value.trim() } : {}),
      ...(el("boBudget").value.trim() ? { budget: el("boBudget").value.trim() } : {}),
      verdict: el("boVerdict").value.trim() || "",
      source: el("boSource").value.trim() || "Trade Estimates",
      dayWiseNote: el("boDayNote").value.trim() || "",
      dayWise,
    },
    platforms,
  };

  try {
    if (state.editingMovieId) {
      await api(`/api/admin/movies/${encodeURIComponent(state.editingMovieId)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      showToast(`Updated "${payload.title}"!`);
    } else {
      await api("/api/admin/movies", { method: "POST", body: JSON.stringify(payload) });
      showToast(`Added "${payload.title}"!`);
    }
    el("movieEditorModal").hidden = true;
    await loadData();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deleteMovie(movieId) {
  const m = state.movies.find((x) => x.id === movieId);
  if (!confirm(`Delete "${m?.title || movieId}" permanently from movies.json?`)) return;
  try {
    await api(`/api/admin/movies/${encodeURIComponent(movieId)}`, { method: "DELETE" });
    showToast(`Deleted "${m?.title || movieId}".`);
    await loadData();
  } catch (err) {
    showToast(err.message, true);
  }
}

function openPlatformEditor(platId = null) {
  state.editingPlatformId = platId;
  const p = platId ? state.platforms.find((x) => x.id === platId) : null;

  el("platformEditorTitle").textContent = p ? `Edit: ${p.name}` : "Add OTT Platform";
  el("pId").readOnly = Boolean(p);
  el("pId").value = p?.id || "";
  el("pName").value = p?.name || "";
  el("pCategory").value = p?.category || "Subscription OTT";
  el("pStarting").value = p?.startingPrice || "";
  el("pUrl").value = p?.officialUrl || "";
  el("pAccent").value = p?.accent || "#f5b942";
  el("pRentBuy").value = p?.rentBuy || "";
  el("pLanguages").value = (p?.languages || []).join(", ");

  el("platformTiersEditorRows").innerHTML = "";
  (p?.plans || []).forEach(addTierRow);
  el("platformEditorModal").hidden = false;
}

async function savePlatform(e) {
  e.preventDefault();
  const plans = [...el("platformTiersEditorRows").querySelectorAll(".dyn-tier-row")]
    .map((r) => ({
      tier: r.querySelector(".t-tier").value.trim(),
      price: r.querySelector(".t-price").value.trim(),
      details: r.querySelector(".t-details").value.trim(),
    }))
    .filter((t) => t.tier && t.price);

  const payload = {
    id: el("pId").value.trim(),
    name: el("pName").value.trim(),
    category: el("pCategory").value.trim(),
    accent: el("pAccent").value,
    officialUrl: el("pUrl").value.trim(),
    startingPrice: el("pStarting").value.trim(),
    plans,
    rentBuy: el("pRentBuy").value.trim(),
    languages: el("pLanguages").value.split(",").map((s) => s.trim()).filter(Boolean),
  };

  try {
    if (state.editingPlatformId) {
      await api(`/api/admin/platforms/${encodeURIComponent(state.editingPlatformId)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      showToast(`Updated platform "${payload.name}"!`);
    } else {
      await api("/api/admin/platforms", { method: "POST", body: JSON.stringify(payload) });
      showToast(`Added platform "${payload.name}"!`);
    }
    el("platformEditorModal").hidden = true;
    await loadData();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function deletePlatform(platId) {
  const p = state.platforms.find((x) => x.id === platId);
  if (!confirm(`Delete platform "${p?.name || platId}"?`)) return;
  try {
    await api(`/api/admin/platforms/${encodeURIComponent(platId)}`, { method: "DELETE" });
    showToast(`Deleted "${p?.name || platId}".`);
    await loadData();
  } catch (err) {
    showToast(err.message, true);
  }
}

function wireEvents() {
  el("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    el("loginError").textContent = "";
    try {
      await api("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ password: el("loginPassword").value }),
      });
      el("loginPassword").value = "";
      await showApp();
    } catch (err) {
      el("loginError").textContent = err.message;
    }
  });

  el("logoutBtn").addEventListener("click", async () => {
    await api("/api/admin/logout", { method: "POST" }).catch(() => {});
    const sess = await api("/api/admin/session").catch(() => ({ isDefaultPassword: false }));
    showLogin(Boolean(sess.isDefaultPassword));
  });

  document.querySelectorAll(".admin-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".admin-tab").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      document.querySelectorAll(".tab-panel").forEach((p) => (p.hidden = true));
      el(`tab-${btn.dataset.tab}`).hidden = false;
    });
  });

  el("adminSearch").addEventListener("input", renderMoviesTable);
  el("adminLangFilter").addEventListener("change", renderMoviesTable);
  el("adminStatusFilter").addEventListener("change", renderMoviesTable);

  el("addMovieBtn").addEventListener("click", () => openMovieEditor(null));
  el("closeMovieEditor").addEventListener("click", () => (el("movieEditorModal").hidden = true));
  el("cancelMovieEditor").addEventListener("click", () => (el("movieEditorModal").hidden = true));
  el("movieEditorForm").addEventListener("submit", saveMovie);
  el("addDayRowBtn").addEventListener("click", () => addDayWiseRow());
  el("addPlatformRowBtn").addEventListener("click", () => addMoviePlatformRow());
  el("mPosterUrl").addEventListener("input", updatePosterPreview);
  el("mGradient").addEventListener("input", updatePosterPreview);
  el("mSymbol").addEventListener("input", updatePosterPreview);
  el("mTitle").addEventListener("input", () => {
    if (!state.editingMovieId) {
      el("mId").value = el("mTitle").value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    }
  });

  el("addPlatformBtn").addEventListener("click", () => openPlatformEditor(null));
  el("closePlatformEditor").addEventListener("click", () => (el("platformEditorModal").hidden = true));
  el("cancelPlatformEditor").addEventListener("click", () => (el("platformEditorModal").hidden = true));
  el("platformEditorForm").addEventListener("submit", savePlatform);
  el("addTierRowBtn").addEventListener("click", () => addTierRow());

  el("runValidateBtn").addEventListener("click", async () => {
    el("toolOutput").textContent = "Running scripts/validate-data.mjs…";
    try {
      const r = await api("/api/admin/validate", { method: "POST" });
      el("toolOutput").textContent = r.output || (r.ok ? "Validation PASSED" : "Validation FAILED");
      showToast(r.ok ? "Validation passed!" : "Validation reported errors.", !r.ok);
    } catch (err) {
      el("toolOutput").textContent = err.message;
      showToast(err.message, true);
    }
  });

  el("runWikiSyncBtn").addEventListener("click", async () => {
    el("toolOutput").textContent = "Syncing official Wikipedia posters (may take ~15s)…";
    try {
      const r = await api("/api/admin/sync-posters", {
        method: "POST",
        body: JSON.stringify({ provider: "wikipedia" }),
      });
      el("toolOutput").textContent = r.output || "Completed.";
      showToast("Wikipedia poster sync completed!");
      await loadData();
    } catch (err) {
      el("toolOutput").textContent = err.message;
      showToast(err.message, true);
    }
  });

  el("runTmdbSyncBtn").addEventListener("click", async () => {
    const apiKey = el("adminTmdbKey").value.trim();
    if (!apiKey) return showToast("Please paste a TMDB v3 API key first.", true);
    el("toolOutput").textContent = "Syncing posters via TMDB API…";
    try {
      const r = await api("/api/admin/sync-posters", {
        method: "POST",
        body: JSON.stringify({ provider: "tmdb", apiKey }),
      });
      el("toolOutput").textContent = r.output || "Completed.";
      showToast(r.ok ? "TMDB sync finished!" : "TMDB sync returned errors.", !r.ok);
      await loadData();
    } catch (err) {
      el("toolOutput").textContent = err.message;
      showToast(err.message, true);
    }
  });

  el("clearConsoleBtn").addEventListener("click", () => (el("toolOutput").textContent = "Ready."));

  el("passwordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const cur = el("currentPassword").value;
    const nw = el("newPassword").value;
    const cf = el("confirmPassword").value;
    if (nw !== cf) return showToast("New passwords do not match.", true);
    try {
      await api("/api/admin/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: cur, newPassword: nw }),
      });
      el("passwordForm").reset();
      showToast("Admin password updated securely!");
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

(async function init() {
  wireEvents();
  try {
    const sess = await api("/api/admin/session");
    if (sess.authenticated) {
      await showApp();
    } else {
      showLogin(Boolean(sess.isDefaultPassword));
    }
  } catch {
    showLogin(false);
  }
})();

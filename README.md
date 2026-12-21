# Movie Info

A legal-only movie discovery website covering **Hindi, Gujarati, South Indian (Tamil, Telugu, Kannada, Malayalam), and Hollywood** cinema.

## What It Includes
- **Latest Releases & Filtering**: Filter by language (`Hindi`, `Gujarati`, `South`), status (`In Theatres` / `Streaming on OTT`), legal platform (`Netflix`, `JioHotstar`, `Amazon Prime Video`, `ShemarooMe`, `SonyLIV`, `Sun NXT`, `BookMyShow`), or search by cast, director, title, or genre.
- **Official Legal Links Only**: Links exclusively to IMDb, official YouTube trailers, Netflix, JioHotstar, Amazon Prime Video, ShemarooMe, SonyLIV, Sun NXT, ZEE5, Aha, BookMyShow, and Sacnilk trade tracking (enforced by `scripts/validate-data.mjs`).
- **OTT & Ticket Cost Guide**: Indicative 2025–2026 India subscription, TVoD rental, and average theatre ticket pricing in INR (₹).
- **Box Office Total & Day-Wise Breakdown**: Leaderboard table + interactive modal chart separating single-day India Net collections from cumulative period totals.
- **Optional Live Official Posters**: Stylized theatrical poster cards render instantly offline. Add a free [TMDB API Key](https://www.themoviedb.org/settings/api) inside the app's **Live Posters** modal or via `npm run sync:tmdb` to pull official poster artwork.

## Run Locally
```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\cinelegal-india
npm run validate
npm start
```
Then open:
- **Public User Website**: `http://localhost:4173` (read-only movie discovery interface)
- **Separate Admin Panel**: `http://localhost:4173/admin` (default password: `admin123` — change it in **Settings** right after login, or set `$env:ADMIN_PASSWORD`)

## Admin Panel Features
- Add / edit / delete movies across **Hindi, Gujarati, South, and Hollywood**
- Live official poster URL preview + Wikipedia/TMDB poster sync tools
- Dynamic **day-wise box office** row editor & **official legal platform/cost/link** editor
- Add / edit / delete OTT platforms & subscription pricing tiers
- One-click legal-link validation, JSON backup downloads, and password change (salted `scrypt` hash stored in `data/.admin-auth.json`, blocked from web access)

## Daily Auto-Update (Legal & Safe)
Instead of scraping Google search pages directly (which violates Google ToS and hits CAPTCHAs), daily updates should run via:
1. **Scheduled Antigravity Automation** using web search + `scripts/validate-data.mjs` to update `data/movies.json` daily with new Hindi, Gujarati, and South releases, OTT debuts, pricing changes, and day-wise box office figures.
2. **Optional TMDB API Sync**:
   ```powershell
   $env:TMDB_API_KEY="YOUR_KEY"
   npm run sync:tmdb
   npm run validate
   ```

## Attribution & Disclaimer
- Box office numbers are trade estimates sourced from public trackers (Sacnilk, Bollywood Hungama, Wikipedia/trade reports).
- OTT subscription and rental prices are indicative India tiers and may change; verify on the official platform before purchase.

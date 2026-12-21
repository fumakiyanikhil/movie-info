import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const moviesPath = path.join(rootDir, "data", "movies.json");
const dryRun = process.argv.includes("--dry-run");
const saveLocal = process.argv.includes("--download");
const postersDir = path.join(rootDir, "assets", "posters");

const UA = "MovieInfoLocalDiscovery/1.0 (https://localhost; educational movie metadata lookup)";

const WIKI_OVERRIDES = {
  "ramayana-part-1-2026": "Ramayana (2026 film)",
  "dhurandhar-2-2026": "Dhurandhar: The Revenge",
  "drishyam-3-hindi-2026": "Drishyam 3 (Hindi film)",
  "hanuman-ansh-2026": "Hanuman Ansh",
  "border-2-2026": "Border 2",
  "king-of-salangpur-2026": "King of Salangpur",
  "dhabkaaro-2026": "Dhabkaaro",
  "laalo-krishna-sada-sahaayate-2025": "Laalo – Krishna Sada Sahaayate",
  "vash-level-2-2025": "Vash Level 2",
  "chaniya-toli-2025": "Chaniya Toli",
  "umbarro-2025": "Umbarro",
  "jailer-2-2026": "Jailer 2",
  "toxic-yash-2026": "Toxic: A Fairy Tale for Grown-Ups",
  "peddi-2026": "Peddi",
  "bethlehem-kudumba-unit-2026": "Bethlehem Kudumba Unit",
  "vaazha-2-2026": "Vaazha II: Biopic of a Billion Bros",
  "king-srk-2026": "King (2026 film)",
  "vrushakarma-2026": "Vrushakarma",
  "spider-man-brand-new-day-2026": "Spider-Man: Brand New Day",
  "avengers-doomsday-2026": "Avengers: Doomsday",
  "the-odyssey-2026": "The Odyssey (2026 film)",
  "dune-part-three-2026": "Dune: Part Three",
  "toy-story-5-2026": "Toy Story 5",
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) return null;
  return res.json();
}

async function getPosterFromWikiPage(pageTitle) {
  // 1) Try REST summary thumbnail first
  const sum = await fetchJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle.replaceAll(" ", "_"))}`
  );
  if (sum?.thumbnail?.source && !sum.thumbnail.source.includes(".svg")) {
    return sum.thumbnail.source.split("?")[0];
  }

  // 2) Try page images list to find official poster file
  const imgs = await fetchJson(
    `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(pageTitle)}&prop=images&imlimit=20&format=json`
  );
  const page = Object.values(imgs?.query?.pages || {})[0];
  const list = (page?.images || []).map((i) => i.title);
  const candidate =
    list.find((t) => /poster|theatrical|first.?look|release/i.test(t) && !/\.svg$/i.test(t)) ||
    list.find((t) => /\.(jpe?g|png|webp)$/i.test(t) && !/commons|logo|flag|star|icon|wiki/i.test(t));

  if (!candidate) return null;

  const info = await fetchJson(
    `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(candidate)}&prop=imageinfo&iiprop=url&iiurlwidth=500&format=json`
  );
  const iPage = Object.values(info?.query?.pages || {})[0];
  const ii = iPage?.imageinfo?.[0];
  return ii?.thumburl || ii?.url || null;
}

async function findWikiTitle(movie) {
  if (WIKI_OVERRIDES[movie.id]) {
    const check = await fetchJson(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(WIKI_OVERRIDES[movie.id].replaceAll(" ", "_"))}`
    );
    if (check?.title && check.type !== "disambiguation") return check.title;
  }
  const q = encodeURIComponent(`${movie.title} ${movie.year} film`);
  const search = await fetchJson(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&format=json&srlimit=1`
  );
  return search?.query?.search?.[0]?.title || null;
}

const data = JSON.parse(fs.readFileSync(moviesPath, "utf8"));
if (saveLocal) fs.mkdirSync(postersDir, { recursive: true });

let found = 0;
let missed = [];

for (const m of data.movies) {
  try {
    const title = await findWikiTitle(m);
    if (!title) {
      missed.push(m.id);
      console.log(`MISS_TITLE | ${m.id}`);
      continue;
    }
    const posterUrl = await getPosterFromWikiPage(title);
    if (!posterUrl) {
      missed.push(m.id);
      console.log(`MISS_POSTER | ${m.id} | wiki="${title}"`);
      continue;
    }
    found += 1;
    console.log(`FOUND | ${m.id} | wiki="${title}" | ${posterUrl}`);
    if (!dryRun) {
      if (saveLocal) {
        const imgRes = await fetch(posterUrl, { headers: { "User-Agent": UA, Accept: "image/*" } });
        if (imgRes.ok) {
          const ct = imgRes.headers.get("content-type") || "";
          const ext = ct.includes("png") ? ".png" : ct.includes("webp") ? ".webp" : ".jpg";
          const filePath = path.join(postersDir, `${m.id}${ext}`);
          const buf = Buffer.from(await imgRes.arrayBuffer());
          fs.writeFileSync(filePath, buf);
          m.posterUrl = `./assets/posters/${m.id}${ext}`;
        } else {
          m.posterUrl = posterUrl;
        }
      } else {
        m.posterUrl = posterUrl;
      }
    }
  } catch (err) {
    missed.push(m.id);
    console.log(`ERR | ${m.id} | ${err.message}`);
  }
  await new Promise((r) => setTimeout(r, 150));
}

if (!dryRun) {
  fs.writeFileSync(moviesPath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

console.log(`\nSummary: ${found}/${data.movies.length} posters found, ${missed.length} missed.`);
if (missed.length) console.log("Missed:", missed.join(", "));

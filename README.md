# Otaku Atlas

Otaku Atlas is a static anime discovery app built with HTML, CSS, and JavaScript. The browser sends public GraphQL queries directly to `https://graphql.anilist.co`. Recommendation ranking, sorting, and filtering run in the browser. The app requires no account login, secrets, or backend.

## Run locally

From the project directory, serve the files with Python 3.

```sh
python3 -m http.server 3000
```

Open <http://localhost:3000>. Use the `#explore` and `#by-user` fragments to link to either view. JavaScript modules need to be served over HTTP.

## Deploy to GitHub Pages

1. Copy the project files, including `.github/workflows/pages.yml`, into the root of a GitHub repository.
2. In the repository’s **Settings → Pages**, choose **GitHub Actions** as the source.
3. Push to `main` or run **Deploy to GitHub Pages** from the **Actions** tab. Update the branch in the workflow if your default branch uses a different name.
4. Open the URL shown by the workflow or in **Settings → Pages**. All asset paths are relative, so the app also works at `https://OWNER.github.io/REPO/`.

## How it works

- **Explore** shows live AniList results sorted by trending, popularity, or score. Choose a genre and use **Load more** to page through results. During an AniList outage, Explore labels the sample catalog and offers a retry. The sample catalog supports genre and score filtering, and uses a fixed order for trending and popularity.
- **By User** reads profile totals and walks every `MediaListCollection` chunk. Completed, watching, repeating, and scored entries inform preference weights. Scores are normalized to 100 for calculations and displayed out of 10. The score distribution includes all visible scored entries. The app distinguishes a missing user, an empty public list, a list AniList does not expose, and temporary API failures.
- **Ranking** combines AniList community recommendations for up to six high-rated titles with candidates from up to three preferred genres. It weighs related-title evidence, genre affinity, and AniList score. It deduplicates results and excludes every title on the visible list, including planning, dropped, and paused entries. Match reasons identify a related title or a preferred genre when available.
- **Caching** stores up to 24 successful responses for five minutes in memory and, when supported, in the current browser tab’s `sessionStorage`. Identical in-flight requests share one response. Rate limiting pauses new requests for the duration in AniList’s `Retry-After` header when available.

## Project files

- `index.html` and `styles.css` provide the interface and responsive layout.
- `app.js` connects the views, controls, and status messages to the data.
- `anilist.js` defines GraphQL queries, pagination, caching, and API error handling.
- `recommend.js` calculates preferences and ranks recommendations.
- `catalog.js` and `assets/covers/` provide the fallback catalog.

## Credits

Live anime and profile data comes from [AniList](https://anilist.co/). The sample catalog uses metadata and aggregate scores adapted from the [anime-offline-database 2026-27 release](https://github.com/manami-project/anime-offline-database/releases/tag/2026-27), under its [ODbL and DbCL licenses](https://github.com/manami-project/anime-offline-database/blob/2026-27/LICENSE). Cover art belongs to the respective rights holders and is sourced from [MyAnimeList](https://myanimelist.net/) through the database’s image references. The moonrise illustration was generated for this project. The font licenses are in `assets/fonts/`.

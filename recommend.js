import { isDiscoverable } from './anilist.js';

const activeStatuses = new Set(['CURRENT', 'COMPLETED', 'REPEATING']);
const byWeight = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]);

export function mediaTitle(media) {
  return media?.title?.english || media?.title?.romaji || media?.title?.native || 'Untitled anime';
}

function add(map, key, amount) {
  if (key) map.set(key, (map.get(key) ?? 0) + amount);
}

export function summarize(entries) {
  const excluded = new Set(entries.map(entry => entry.mediaId));
  const genres = new Map();
  const tags = new Map();
  const studios = new Map();
  const distribution = Array(10).fill(0);
  const favorites = [];
  let totalScore = 0;
  let rated = 0;
  let completed = 0;

  for (const entry of entries) {
    if (entry.status === 'COMPLETED' || entry.status === 'REPEATING') completed += 1;
    const score = Math.max(0, Math.min(100, Number(entry.score) || 0));
    if (score > 0) {
      totalScore += score;
      rated += 1;
      distribution[Math.max(0, Math.ceil(score / 10) - 1)] += 1;
    }
    if ((!activeStatuses.has(entry.status) && !score) || !isDiscoverable(entry.media)) continue;
    const { media } = entry;
    const weight = score ? (score / 75) ** 2 : 1;
    for (const genre of media.genres ?? []) add(genres, genre, weight);
    for (const tag of media.tags ?? []) {
      if (tag && tag.rank >= 55 && !tag.isAdult && !tag.isMediaSpoiler && !tag.isGeneralSpoiler) {
        add(tags, tag.name, weight * tag.rank / 100);
      }
    }
    for (const studio of media.studios?.nodes ?? []) add(studios, studio?.name, weight);
    if (score >= 65 && (activeStatuses.has(entry.status) || entry.status === 'PAUSED')) favorites.push({ media, score });
  }

  return {
    excluded, rated, completed, distribution, average: rated ? totalScore / rated : null,
    genres: new Map([...genres].sort(byWeight)), tags: [...tags].sort(byWeight), studios: [...studios].sort(byWeight),
    favorites: favorites.sort((a, b) => b.score - a.score || a.media.id - b.media.id).slice(0, 6),
  };
}

export function rankRecommendations(preferences, related, candidates) {
  const pool = new Map();
  const favorites = new Map(preferences.favorites.map(favorite => [favorite.media.id, favorite]));
  const preferredGenres = [...preferences.genres.keys()].slice(0, 5);
  const maxGenreWeight = preferences.genres.get(preferredGenres[0]) || 1;
  function collect(media) {
    if (!isDiscoverable(media) || preferences.excluded.has(media.id)) return null;
    if (!pool.has(media.id)) pool.set(media.id, { media, evidence: 0, favorite: null, bestLink: 0 });
    return pool.get(media.id);
  }
  for (const media of candidates) collect(media);
  for (const item of related) {
    if (!item) continue;
    const favorite = favorites.get(item.id);
    if (!favorite) continue;
    for (const link of item.recommendations?.nodes ?? []) {
      if (!link || link.rating < 0) continue;
      const candidate = collect(link.mediaRecommendation);
      if (!candidate) continue;
      const evidence = (favorite.score / 100) * (1.45 + Math.min(Math.log1p(link.rating || 0), 5) * 0.19);
      candidate.evidence += evidence;
      if (evidence > candidate.bestLink) {
        candidate.bestLink = evidence;
        candidate.favorite = favorite.media;
      }
    }
  }
  return [...pool.values()].map(({ media, evidence, favorite }) => {
    const matches = preferredGenres.filter(genre => media.genres?.includes(genre));
    const genreScore = matches.reduce((total, genre) => total + preferences.genres.get(genre) / maxGenreWeight, 0);
    const quality = (media.averageScore ?? 60) / 100;
    const match = 2.45 * Math.log1p(evidence) + 1.65 * Math.log1p(genreScore) + quality;
    const reason = favorite ? `Because you rated ${mediaTitle(favorite)}` : matches.length ? `Matches your ${matches.slice(0, 2).join(' & ')} taste` : 'Highly rated on AniList';
    return { ...media, match, reason };
  }).sort((a, b) => b.match - a.match || (b.averageScore ?? 0) - (a.averageScore ?? 0) || a.id - b.id);
}

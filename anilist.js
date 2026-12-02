const ENDPOINT = 'https://graphql.anilist.co';
const TTL = 5 * 60 * 1000;
const MAX_ENTRIES = 24;
const STORAGE_KEY = 'otaku-atlas:anilist:v1';
const orders = { trending: 'TRENDING_DESC', popular: 'POPULARITY_DESC', score: 'SCORE_DESC' };
const blockedGenres = ['Hentai', 'Ecchi'];
const pending = new Map();
const cache = new Map();
let cooldownUntil = 0;

try {
  const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
  for (const [key, record] of stored) {
    if (record.expires > Date.now()) cache.set(key, record);
  }
} catch { /* The in-memory cache works when session storage is disabled. */ }

export class AniListError extends Error {
  constructor(message, status = 0, retryAt = 0) {
    super(message);
    this.name = 'AniListError';
    this.status = status;
    this.retryAt = retryAt;
  }
}

function remember(key, data) {
  for (const [storedKey, record] of cache) {
    if (record.expires <= Date.now()) cache.delete(storedKey);
  }
  cache.delete(key);
  cache.set(key, { data, expires: Date.now() + TTL });
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...cache])); } catch { /* Keep in-memory data. */ }
}

async function send(query, variables) {
  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    const message = error.name === 'TimeoutError' ? 'AniList took too long to respond.' : 'Could not connect to AniList.';
    throw new AniListError(message);
  }

  const body = await response.json().catch(() => null);
  const firstError = body?.errors?.[0];
  const status = Number(firstError?.status ?? firstError?.extensions?.status ?? response.status);
  if (status === 429 || response.status === 429 || /rate limit|too many requests/i.test(firstError?.message ?? '')) {
    const header = response.headers.get('Retry-After');
    const seconds = Number(header);
    const time = header && Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(header ?? '');
    cooldownUntil = Number.isFinite(time) && time > Date.now() ? time : Date.now() + 60000;
    throw new AniListError('AniList is receiving too many requests.', 429, cooldownUntil);
  }
  if (!response.ok || firstError || !body?.data) {
    const apiStatus = !body && [401, 403, 404].includes(status) ? 0 : status;
    throw new AniListError(firstError?.message ?? 'AniList could not complete the request.', apiStatus);
  }
  return body.data;
}

function request(query, variables) {
  const key = JSON.stringify([query, variables]);
  const record = cache.get(key);
  if (record?.expires > Date.now()) return Promise.resolve(record.data);
  if (cache.has(key)) cache.delete(key);
  if (pending.has(key)) return pending.get(key);
  if (Date.now() < cooldownUntil) {
    return Promise.reject(new AniListError('AniList is receiving too many requests.', 429, cooldownUntil));
  }
  const response = send(query, variables).then(data => {
    remember(key, data);
    return data;
  }).finally(() => pending.delete(key));
  pending.set(key, response);
  return response;
}

const cardFields = `
  id title { english romaji native } coverImage { large extraLarge color }
  genres averageScore popularity episodes format isAdult
`;
const preferenceFields = `
  id title { english romaji native } genres isAdult
  tags { name rank isAdult isMediaSpoiler isGeneralSpoiler }
  studios(isMain: true) { nodes { name } }
`;

const exploreQuery = `query Explore($page: Int!, $genre: String, $sort: [MediaSort!]!, $blocked: [String!]!) {
  Page(page: $page, perPage: 24) {
    pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, genre: $genre, genre_not_in: $blocked, sort: $sort) { ${cardFields} }
  }
}`;

export async function fetchExplore({ page, genre, sort }) {
  const { Page } = await request(exploreQuery, {
    page, genre: genre || null, sort: [orders[sort], 'POPULARITY_DESC'].filter((value, index, values) => values.indexOf(value) === index),
    blocked: blockedGenres,
  });
  return { entries: (Page?.media ?? []).filter(isDiscoverable), hasMore: Boolean(Page?.pageInfo?.hasNextPage) };
}

const profileQuery = `query Profile($name: String!) {
  User(name: $name) {
    id name avatar { large }
    statistics { anime { count episodesWatched minutesWatched meanScore } }
  }
}`;

export async function fetchProfile(name) {
  const { User } = await request(profileQuery, { name: name.toLowerCase() });
  if (!User) throw new AniListError('User not found.', 404);
  return User;
}

const listQuery = `query AnimeList($id: Int!, $chunk: Int!) {
  MediaListCollection(userId: $id, type: ANIME, chunk: $chunk, perChunk: 300) {
    hasNextChunk
    lists { entries { mediaId status score(format: POINT_100) media { ${preferenceFields} } } }
  }
}`;

export async function fetchAnimeList(id) {
  const entries = new Map();
  let chunk = 1;
  let hasNextChunk;
  do {
    const { MediaListCollection: collection } = await request(listQuery, { id, chunk });
    if (!collection) throw new AniListError('The anime list is not public.', 403);
    for (const list of collection.lists ?? []) {
      for (const entry of list?.entries ?? []) {
        if (entry?.mediaId) entries.set(entry.mediaId, entry);
      }
    }
    hasNextChunk = collection.hasNextChunk;
    chunk += 1;
  } while (hasNextChunk);
  return [...entries.values()];
}

const relatedQuery = `query Related($ids: [Int!]!) {
  Page(perPage: 6) {
    media(id_in: $ids, type: ANIME) {
      id recommendations(perPage: 9, sort: [RATING_DESC]) {
        nodes { rating mediaRecommendation { ${cardFields} } }
      }
    }
  }
}`;

export async function fetchRelated(ids) {
  if (!ids.length) return [];
  const { Page } = await request(relatedQuery, { ids });
  return Page?.media ?? [];
}

const genresQuery = `query SimilarGenres($first: String, $second: String, $third: String, $blocked: [String!]!) {
  first: Page(perPage: 24) { media(type: ANIME, isAdult: false, genre: $first, genre_not_in: $blocked, sort: [SCORE_DESC, POPULARITY_DESC]) { ${cardFields} } }
  second: Page(perPage: 24) { media(type: ANIME, isAdult: false, genre: $second, genre_not_in: $blocked, sort: [POPULARITY_DESC, SCORE_DESC]) { ${cardFields} } }
  third: Page(perPage: 24) { media(type: ANIME, isAdult: false, genre: $third, genre_not_in: $blocked, sort: [POPULARITY_DESC, SCORE_DESC]) { ${cardFields} } }
}`;

export async function fetchGenreCandidates(genres) {
  const [first, second = first, third = second] = genres;
  const pages = await request(genresQuery, { first: first ?? null, second: second ?? null, third: third ?? null, blocked: blockedGenres });
  return Object.values(pages).flatMap(page => page?.media ?? []);
}

export function isDiscoverable(media) {
  return Boolean(media?.id && !media.isAdult && !media.genres?.some(genre => blockedGenres.includes(genre)));
}

import { AniListError, fetchExplore, fetchProfile, fetchAnimeList, fetchRelated, fetchGenreCandidates } from './anilist.js';
import { mediaTitle, summarize, rankRecommendations } from './recommend.js';
import { catalog } from './catalog.js';

const $ = id => document.getElementById(id);
const icons = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.7 8.3-2 5.4-5.4 2 2-5.4 5.4-2Z"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"/>',
  sparkles: '<path d="m9 3 1.7 4.3L15 9l-4.3 1.7L9 15l-1.7-4.3L3 9l4.3-1.7L9 3ZM17.5 12l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2 1.2-2.8ZM18 3v4M16 5h4"/>',
  sort: '<path d="M4 7h16M4 12h11M4 17h6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  star: '<path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9L12 2.8Z"/>',
  flame: '<path d="M12 22c4.4 0 7.4-3 7.4-6.9 0-3.5-2.3-6.4-4.1-7.9.4 2.8-1 3.8-2 4.3.1-3.5-2.1-7.3-4.5-9.5.3 3.8-1.3 5.9-2.7 7.6-1.4 1.7-2 3.3-2 5.5C4.1 19 7.4 22 12 22Z"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const icon = name => `<i data-icon="${name}" aria-hidden="true">${svg(name)}</i>`;
for (const node of document.querySelectorAll('[data-icon]')) {
  node.innerHTML = svg(node.dataset.icon);
  node.setAttribute('aria-hidden', 'true');
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const number = new Intl.NumberFormat();
const genrePills = ['Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy', 'Mystery', 'Romance', 'Sci-Fi', 'Slice of Life'];
const otherGenres = ['Horror', 'Mecha', 'Music', 'Psychological', 'Sports', 'Supernatural', 'Thriller'];
const formats = { TV: 'TV', TV_SHORT: 'TV Short', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Music' };
const explore = { sort: 'trending', genre: '', page: 1, items: [], hasMore: false, fallback: false, loading: false, request: 0, shown: 12, error: null };
const user = { request: 0, items: [], username: '' };

function imageSrc(value) {
  if (typeof value !== 'string') return '';
  if (/^\.\/assets\/covers\/\d+\.webp$/.test(value)) return value;
  try { return new URL(value).protocol === 'https:' ? value : ''; } catch { return ''; }
}

function skeletons(count = 6) {
  return Array.from({ length: count }, () => '<div class="skeleton" aria-hidden="true"><div class="skeleton-cover"></div><div class="skeleton-copy"><div class="skeleton-bar"></div><div class="skeleton-bar"></div></div></div>').join('');
}

function notice(title, description, retry) {
  return `<div class="notice">${icon('info')}<div class="notice-body"><strong>${escape(title)}</strong>${description ? `<p>${escape(description)}</p>` : ''}</div>${retry ? `<button type="button" data-action="${retry}">Try again</button>` : ''}</div>`;
}

function mediaCard(media, index, sampled = false) {
  const title = mediaTitle(media);
  const cover = imageSrc(media.coverImage?.large || media.coverImage?.extraLarge);
  const score = media.averageScore > 0 ? (media.averageScore / 10).toFixed(1) : null;
  const scoreLabel = sampled ? 'Sample catalog score' : 'AniList average score';
  const format = formats[media.format] ?? 'Unknown format';
  const episodes = media.episodes > 0 && media.format !== 'MOVIE' ? `<span aria-hidden="true">·</span><span>${Number(media.episodes)} ${media.episodes === 1 ? 'ep' : 'eps'}</span>` : '';
  const genres = media.genres?.slice(0, 3) ?? [];
  return `<article class="anime-card">
    <a href="https://anilist.co/anime/${Number(media.id)}" target="_blank" rel="noopener noreferrer" aria-label="${escape(title)} on AniList (opens in a new tab)">
      <div class="cover">${icon('grid')}${cover ? `<img src="${escape(cover)}" alt="" decoding="async" ${index > 5 ? 'loading="lazy"' : ''}>` : ''}${score ? `<span class="score" title="${scoreLabel}" aria-label="${scoreLabel} ${score} out of 10">${icon('star')}${score}</span>` : ''}</div>
      <div class="card-copy"><h3>${escape(title)}</h3><div class="card-meta"><span>${escape(format)}</span>${episodes}</div>
      ${genres.length ? `<p class="card-genres" title="${escape(media.genres.join(', '))}">${genres.map(escape).join(' · ')}</p>` : ''}
      ${media.reason ? `<p class="card-reason">${icon('sparkles')}${escape(media.reason)}</p>` : ''}</div>
    </a>
  </article>`;
}

function errorCopy(error) {
  if (error?.status === 429) {
    const seconds = Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000));
    return ['AniList rate limit reached', `Try again in about ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`];
  }
  return ['AniList is unavailable', 'We couldn’t load data from AniList right now. Please try again.'];
}

function renderGenreControls() {
  const pills = [['', 'All genres'], ...genrePills.map(genre => [genre, genre])];
  $('explore-genres').innerHTML = pills.map(([value, name]) =>
    `<button type="button" class="pill" data-genre="${escape(value)}" aria-pressed="${value === explore.genre}">${escape(name)}</button>`).join('') +
    `<label class="select-shell pill${otherGenres.includes(explore.genre) ? ' is-selected' : ''}"><span class="sr-only">More genres</span><select id="more-genres"><option value="" disabled${otherGenres.includes(explore.genre) ? '' : ' selected'}>More genres</option>${otherGenres.map(genre => `<option${genre === explore.genre ? ' selected' : ''}>${genre}</option>`).join('')}</select>${icon('chevron')}</label>`;
}

function changeGenre(genre) {
  if (explore.genre === genre) return;
  explore.genre = genre;
  for (const button of $('explore-genres').querySelectorAll('[data-genre]')) {
    button.setAttribute('aria-pressed', String(button.dataset.genre === genre));
  }
  const dropdown = $('more-genres');
  dropdown.value = otherGenres.includes(genre) ? genre : '';
  dropdown.parentElement.classList.toggle('is-selected', Boolean(dropdown.value));
  loadExplore();
}

function renderExplore(appendFrom = null) {
  const items = explore.fallback ? explore.items.slice(0, explore.shown) : explore.items;
  const labels = { trending: 'Trending now', popular: 'Most popular', score: 'Highest rated' };
  const label = explore.fallback ? 'Sample catalog' : labels[explore.sort];
  const contextIcon = !explore.fallback && explore.sort === 'trending' ? 'flame' : 'grid';
  $('explore-context').innerHTML = `${icon(contextIcon)}${label}${explore.genre ? ` · ${escape(explore.genre)}` : ''}`;
  $('explore-count').textContent = explore.loading && !items.length ? 'Loading anime…' : `${items.length} ${items.length === 1 ? 'title' : 'titles'}`;
  $('explore-results').setAttribute('aria-busy', String(explore.loading));
  const unavailable = explore.error ? errorCopy(explore.error) : null;
  if (unavailable && explore.fallback) {
    const message = explore.error.status === 429 ? `${unavailable[0]}. ${unavailable[1]}` : 'Live AniList data is unavailable. Showing a small sample catalog.';
    $('explore-notice').innerHTML = `<div class="inline-notice">${icon('info')}<span>${escape(message)}</span><button type="button" data-action="retry-explore">Retry live data</button></div>`;
  } else {
    $('explore-notice').innerHTML = unavailable ? notice(...unavailable, 'retry-more') : '';
  }
  if (explore.loading && !items.length) {
    $('explore-results').innerHTML = skeletons();
  } else if (items.length) {
    const start = appendFrom ?? 0;
    const cards = items.slice(start).map((media, index) => mediaCard(media, start + index, explore.fallback)).join('');
    if (appendFrom === null) $('explore-results').innerHTML = cards;
    else $('explore-results').insertAdjacentHTML('beforeend', cards);
  } else {
    $('explore-results').innerHTML = '';
    $('explore-notice').insertAdjacentHTML('beforeend', notice('No anime found', 'Try selecting a different genre.'));
  }
  const hasMore = explore.fallback ? explore.items.length > explore.shown : explore.hasMore;
  $('explore-more').hidden = !hasMore;
  $('load-more').disabled = explore.loading;
  $('load-more').textContent = explore.loading ? 'Loading…' : 'Load more';
}

async function loadExplore(append = false) {
  const request = ++explore.request;
  if (!append) {
    Object.assign(explore, { page: 1, items: [], hasMore: false, fallback: false, shown: 12 });
  }
  Object.assign(explore, { error: null, loading: true });
  const page = append ? explore.page + 1 : 1;
  const previous = append ? explore.items.length : null;
  renderExplore(previous);
  try {
    const result = await fetchExplore({ page, sort: explore.sort, genre: explore.genre });
    if (request !== explore.request) return;
    const merged = new Map(explore.items.map(media => [media.id, media]));
    for (const media of result.entries) merged.set(media.id, media);
    Object.assign(explore, { items: [...merged.values()], page, hasMore: result.hasMore, loading: false });
    renderExplore(previous);
  } catch (error) {
    if (request !== explore.request) return;
    Object.assign(explore, { error, loading: false });
    if (!append) {
      explore.fallback = true;
      explore.items = catalog.filter(media => !explore.genre || media.genres.includes(explore.genre));
      if (explore.sort === 'score') explore.items.sort((a, b) => b.averageScore - a.averageScore);
    }
    renderExplore(previous);
  }
}

function statTags(items) {
  return items.length ? `<ul class="profile-tags">${items.map(name => `<li>${escape(name)}</li>`).join('')}</ul>` : '<p class="quiet">No data yet.</p>';
}

function formatWatched(stats) {
  if (!Number.isFinite(stats?.minutesWatched)) return '—';
  const hours = stats.minutesWatched / 60;
  return hours > 0 && hours < 1 ? `${stats.minutesWatched} min` : `${number.format(Math.round(hours))} h`;
}

function renderProfile(profile, preferences) {
  const stats = profile.statistics?.anime;
  const avatar = imageSrc(profile.avatar?.large);
  const metrics = [['On AniList', Number.isFinite(stats?.count) ? number.format(stats.count) : '—'], ['Completed', preferences ? number.format(preferences.completed) : '—'], ['Time watched', formatWatched(stats)], ['Average score', preferences?.average != null ? `${(preferences.average / 10).toFixed(1)} / 10` : stats?.meanScore > 0 ? `${(stats.meanScore / 10).toFixed(1)} / 10` : '—']];
  const distribution = preferences?.distribution ?? [];
  const largest = Math.max(1, ...distribution);
  const bins = distribution.map((count, index) => {
    const range = `Above ${index} up to ${index + 1} out of 10`;
    return `<div class="bin" role="listitem" aria-label="${range}: ${count}" title="${range}: ${count}"><span class="bin-track"><span class="bin-fill" style="height:${count / largest * 100}%"></span></span><span aria-hidden="true">${index + 1}</span></div>`;
  });
  $('user-profile').innerHTML = `<section class="profile-panel" aria-labelledby="profile-name">
    <div class="profile-head"><div class="avatar">${icon('user')}${avatar ? `<img alt="" src="${escape(avatar)}">` : ''}</div><div><h2 id="profile-name">${escape(profile.name)}</h2><a class="profile-link" href="https://anilist.co/user/${encodeURIComponent(profile.name)}/" target="_blank" rel="noopener noreferrer">View on AniList</a></div></div>
    <dl class="metrics">${metrics.map(([label, value]) => `<div class="metric"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
    ${preferences ? `<div class="profile-detail"><div><h3>Top genres</h3>${statTags([...preferences.genres.keys()].slice(0, 5))}<h3>Top tags</h3>${statTags(preferences.tags.slice(0, 5).map(([name]) => name))}<h3>Top studios</h3>${statTags(preferences.studios.slice(0, 4).map(([name]) => name))}</div>
    <div><h3>Score distribution</h3><p class="quiet">${number.format(preferences.rated)} rated ${preferences.rated === 1 ? 'title' : 'titles'} · Scores out of 10</p>${preferences.rated ? `<div class="histogram" role="list" aria-label="Number of titles in each score range">${bins.join('')}</div>` : ''}</div></div>` : ''}</section>`;
}

function setOptions(select, values, label) {
  select.innerHTML = `<option value="">${label}</option>` + values.map(value => `<option value="${escape(value)}">${escape(select.id === 'user-format' ? formats[value] ?? value : value)}</option>`).join('');
}

function renderRecommendations() {
  const genre = $('user-genre').value;
  const format = $('user-format').value;
  const items = user.items.filter(media => (!genre || media.genres?.includes(genre)) && (!format || media.format === format));
  if ($('user-sort').value === 'score') items.sort((a, b) => (b.averageScore ?? 0) - (a.averageScore ?? 0) || b.match - a.match);
  $('user-count').textContent = `${items.length} ${items.length === 1 ? 'match' : 'matches'}`;
  $('user-results').innerHTML = items.map((media, index) => mediaCard(media, index)).join('');
  const empty = $('user-filter-empty');
  if (empty) empty.remove();
  if (!items.length && user.items.length) {
    $('recommendation-notice').insertAdjacentHTML('beforeend', `<div id="user-filter-empty">${notice('No matches for these filters', 'Choose a different genre or format.')}</div>`);
  }
}

function userLoading(title, description) {
  $('user-status').innerHTML = `<div class="notice">${icon('search')}<div class="notice-body"><strong>${escape(title)}</strong><p>${escape(description)}</p></div></div>`;
}

async function loadUser(name) {
  const request = ++user.request;
  user.username = name;
  user.items = [];
  $('user-profile').replaceChildren();
  $('user-recommendations').hidden = true;
  $('recommendation-controls').hidden = true;
  $('recommendation-notice').replaceChildren();
  $('user-count').textContent = '';
  $('user-results').replaceChildren();
  $('user-results').setAttribute('aria-busy', 'false');
  userLoading('Looking up AniList profile', `Searching for ${name}.`);
  let profile;
  let entries;
  try {
    profile = await fetchProfile(name);
    if (request !== user.request) return;
    userLoading('Loading anime list', `Reading ${profile.name}’s public anime entries.`);
    entries = await fetchAnimeList(profile.id);
  } catch (error) {
    if (request !== user.request) return;
    if (profile) renderProfile(profile);
    if (!profile && (error.status === 404 || /not found/i.test(error.message))) {
      $('user-status').innerHTML = notice('AniList user not found', 'Check the username and try again.');
    } else if (profile && (error.status === 401 || error.status === 403 || error.status === 404 || /private|not public|forbidden/i.test(error.message))) {
      $('user-status').innerHTML = notice('This anime list is unavailable', 'The profile is visible, but AniList didn’t share its anime list. It may be private.');
    } else {
      $('user-status').innerHTML = notice(...errorCopy(error), 'retry-user');
    }
    return;
  }
  if (request !== user.request) return;
  const preferences = summarize(entries);
  renderProfile(profile, preferences);
  if (!entries.length) {
    const title = profile.statistics?.anime?.count > 0 ? 'No public anime entries' : 'This anime list is empty';
    $('user-status').innerHTML = notice(title, 'Recommendations need entries visible on AniList. Try another public profile.');
    return;
  }
  $('user-status').replaceChildren();
  $('user-recommendations').hidden = false;
  if (!preferences.genres.size && !preferences.favorites.length) {
    $('recommendation-notice').innerHTML = notice('A little more watch history is needed', 'Recommendations use scores and anime you’re watching or have finished.');
    return;
  }
  $('user-count').textContent = 'Finding matches…';
  $('user-results').setAttribute('aria-busy', 'true');
  $('user-results').innerHTML = skeletons();
  const [related, genrePool] = await Promise.allSettled([
    fetchRelated(preferences.favorites.map(({ media }) => media.id)),
    fetchGenreCandidates([...preferences.genres.keys()].slice(0, 3)),
  ]);
  if (request !== user.request) return;
  $('user-results').setAttribute('aria-busy', 'false');
  user.items = rankRecommendations(preferences, related.value ?? [], genrePool.value ?? []);
  const failed = [related, genrePool].find(result => result.status === 'rejected');
  if (failed && !user.items.length) {
    $('recommendation-notice').innerHTML = notice(...errorCopy(failed.reason), 'retry-user');
  } else if (failed) {
    const description = failed.reason.status === 429 ? errorCopy(failed.reason)[1] : 'Some AniList suggestions couldn’t load.';
    $('recommendation-notice').innerHTML = notice('Showing available matches', description, 'retry-user');
  } else if (!user.items.length) {
    $('recommendation-notice').innerHTML = notice('No new matches found', 'The available matches are already on this profile’s anime list.');
  }
  setOptions($('user-genre'), [...new Set(user.items.flatMap(media => media.genres ?? []))].sort(), 'All genres');
  setOptions($('user-format'), [...new Set(user.items.map(media => media.format).filter(Boolean))].sort(), 'All formats');
  $('user-sort').value = 'match';
  $('recommendation-controls').hidden = !user.items.length;
  renderRecommendations();
}

function route() {
  const byUser = location.hash === '#by-user';
  $('explore-view').hidden = byUser;
  $('user-view').hidden = !byUser;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if ((link.dataset.nav === 'user') === byUser) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (!byUser && !explore.request) loadExplore();
}

$('browse').addEventListener('click', () => {
  $('explore-heading').focus({ preventScroll: true });
  $('explore-catalog').scrollIntoView();
});
$('explore-genres').addEventListener('click', event => {
  const button = event.target.closest('[data-genre]');
  if (button) changeGenre(button.dataset.genre);
});
$('explore-genres').addEventListener('change', event => changeGenre(event.target.value));
$('explore-sort').addEventListener('change', event => {
  explore.sort = event.target.value;
  loadExplore();
});
$('load-more').addEventListener('click', () => {
  if (explore.loading) return;
  if (!explore.fallback) { loadExplore(true); return; }
  const previous = explore.shown;
  explore.shown += 12;
  renderExplore(previous);
});
$('profile-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('username').value.trim();
  if (!name) {
    $('user-status').innerHTML = notice('Enter an AniList username', 'Use the name shown on the public AniList profile.');
    return;
  }
  loadUser(name);
});
for (const id of ['user-sort', 'user-genre', 'user-format']) $(id).addEventListener('change', renderRecommendations);
document.addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'retry-explore') loadExplore();
  if (action === 'retry-more') loadExplore(true);
  if (action === 'retry-user') loadUser(user.username);
});
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && event.target.closest('.cover, .avatar')) event.target.remove();
}, true);
window.addEventListener('hashchange', route);
renderGenreControls();
route();

const API = 'https://raw.githubusercontent.com/AirwaveDB/api/main/v1';
const PLAYLISTS = 'https://raw.githubusercontent.com/AirwaveDB/streams/main/streams';
const PAGE_SIZE = 48;

const country = document.querySelector('#country');
const search = document.querySelector('#search');
const type = document.querySelector('#type');
const status = document.querySelector('#status');
const stationsEl = document.querySelector('#stations');
const summary = document.querySelector('#summary');
const more = document.querySelector('#more');
const template = document.querySelector('#station-template');
const countryLinks = document.querySelector('#country-links');
const playlistLink = document.querySelector('#playlist-link');
const jsonLink = document.querySelector('#json-link');

const countryTitle = document.querySelector('#country-title');
const findCountry = document.querySelector('#find-country');
const countryList = document.querySelector('#country-list');
const noCountry = document.querySelector('#no-country');
const clear = document.querySelector('#clear');
const selectedStreams = new WeakMap();
const compactLayout = matchMedia('(max-width: 930px), (max-height: 420px)');
const narrowSearch = matchMedia('(max-width: 700px)');

function updatePlaceholder() {
  search.placeholder = narrowSearch.matches ? 'Search stations' : 'Search stations, genres or languages';
}
narrowSearch.addEventListener('change', updatePlaceholder);
updatePlaceholder();

const retry = document.querySelector('#retry');
const audio = document.querySelector('#audio');
const bar = document.querySelector('#player-bar');
const toggle = document.querySelector('#player-toggle');
const mute = document.querySelector('#player-mute');
const stop = document.querySelector('#player-stop');
const playerName = document.querySelector('#player-name');
const playerStatus = document.querySelector('#player-status');

let playing = null;
let playbackState = 'Paused';
let playbackVersion = 0;
let countryItems = [];
let retryLoad = () => init();
let current = [];
let countryRequest;
let visibleCount = PAGE_SIZE;
let countryNames;
let languageNames;
try {
  countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
  languageNames = new Intl.DisplayNames(['en'], { type: 'language' });
} catch {
  // Keep the directory usable with ISO codes on older browsers.
}

function displayName(names, code) {
  try { return names?.of(code) || code; } catch { return code; }
}

const countryName = (code) => displayName(countryNames, code);
const languageName = (code) => displayName(languageNames, code);

function countryUrl(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('country', code.toLowerCase());
  else url.searchParams.delete('country');
  url.hash = '';
  return url;
}

function populateCountries(countries) {
  country.options.length = 1;
  countryItems = countries.map(({ code, stationCount }) => {
    const name = countryName(code);
    const count = stationCount.toLocaleString();
    country.add(new Option(`${name} (${count})`, code));

    const link = document.createElement('a');
    link.href = countryUrl(code);
    link.dataset.code = code;
    link.dataset.name = name.toLocaleLowerCase();

    const prefix = document.createElement('span');
    prefix.className = 'code';
    prefix.textContent = code;
    const total = document.createElement('span');
    total.className = 'count';
    total.textContent = count;
    const unit = document.createElement('span');
    unit.className = 'sr-only';
    unit.textContent = stationCount === 1 ? ' station' : ' stations';
    total.append(unit);
    link.append(prefix, ` ${name} `, total);
    link.tabIndex = -1;
    return link;
  });
  countryList.replaceChildren(...countryItems);
  findCountry.disabled = false;
  country.disabled = false;
}

function centerCountry() {
  const selected = countryList.querySelector('[aria-current]');
  if (!selected || compactLayout.matches) return;
  // Start on a full row, even when some names wrap.
  let top = selected;
  const half = (countryList.clientHeight - selected.offsetHeight) / 2;
  while (top.previousElementSibling && selected.offsetTop - top.previousElementSibling.offsetTop <= half) {
    top = top.previousElementSibling;
  }
  countryList.scrollTop += top.getBoundingClientRect().top - countryList.getBoundingClientRect().top - 2;
}

let countryTabStop;
function setCountryTabStop(link) {
  if (countryTabStop) countryTabStop.tabIndex = -1;
  if (link) link.tabIndex = 0;
  countryTabStop = link;
}

function filterCountries() {
  const query = findCountry.value.trim().toLocaleLowerCase();
  const matches = countryItems.filter(link => link.dataset.name.includes(query));
  const exact = countryItems.find(link => link.dataset.code.toLocaleLowerCase() === query);
  // A two-letter ISO code takes precedence over incidental name matches.
  if (exact) {
    const index = matches.indexOf(exact);
    if (index !== -1) matches.splice(index, 1);
    matches.unshift(exact);
  }
  countryList.replaceChildren(...matches);
  noCountry.hidden = matches.length > 0;
  setCountryTabStop(query ? matches[0] : countryList.querySelector('[aria-current]'));
  if (query) countryList.scrollTop = 0;
  else centerCountry();
}

function showCountry(code) {
  const restoreFocus = countryList.contains(document.activeElement);
  const recenter = Boolean(findCountry.value) || !countryList.querySelector('[aria-current]') || compactLayout.matches;
  if (findCountry.value) {
    findCountry.value = '';
    countryList.replaceChildren(...countryItems);
    noCountry.hidden = true;
  }
  country.value = code;
  countryTitle.textContent = code ? countryName(code) : 'Directory';
  countryList.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const link = countryItems.find(item => item.dataset.code === code);
  link?.setAttribute('aria-current', 'page');
  setCountryTabStop(link);
  if (recenter) centerCountry();
  if (restoreFocus) link?.focus({ preventScroll: true });
  void loadCountry(code);
}

function chooseCountry(code) {
  history.replaceState(null, '', countryUrl(code));
  window.scrollTo(0, 0);
  showCountry(code);
}

findCountry.addEventListener('input', filterCountries);
findCountry.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  const first = countryList.querySelector('[tabindex="0"]');
  if (!first) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    first.focus();
  } else if (event.key === 'Enter' && findCountry.value.trim()) {
    event.preventDefault();
    chooseCountry(first.dataset.code);
  }
});
countryList.addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  chooseCountry(link.dataset.code);
});
// One tab stop for the country list; arrow keys move without loading a new directory.
countryList.addEventListener('keydown', (event) => {
  const links = Array.from(countryList.children);
  const index = links.indexOf(event.target);
  if (index < 0) return;
  let next;
  switch (event.key) {
    case 'ArrowUp': next = Math.max(0, index - 1); break;
    case 'ArrowDown': next = Math.min(links.length - 1, index + 1); break;
    case 'Home': next = 0; break;
    case 'End': next = links.length - 1; break;
    default: return;
  }
  event.preventDefault();
  setCountryTabStop(links[next]);
  links[next].focus();
});
compactLayout.addEventListener('change', centerCountry);

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function icon(element, id) {
  element.querySelector('svg use')?.setAttribute('href', `lucide.svg#${id}`);
}

function playback(state) {
  playbackState = state;
  const busy = state === 'On air' || state === 'Connecting…' || state === 'Buffering…';
  playerStatus.textContent = state;
  playerStatus.toggleAttribute('data-error', state === 'Stream unavailable');
  toggle.setAttribute('aria-label', busy ? 'Pause radio' : 'Play radio');
  icon(toggle, busy ? 'pause' : 'play');
  for (const button of stationsEl.querySelectorAll('.play[data-stream]')) {
    const active = busy && playing?.station === button.dataset.station && playing?.url === button.dataset.stream;
    button.dataset.playing = String(active);
    button.querySelector('span').textContent = active ? 'Pause' : 'Play';
    button.setAttribute('aria-label', (active ? 'Pause ' : 'Play ') + button.dataset.name);
    icon(button, active ? 'pause' : 'play');
  }
}

async function tune(station, name, url) {
  const version = ++playbackVersion;
  if (playing?.url !== url || audio.error) audio.src = url;
  playing = {station,name,url};
  playerName.textContent = name;
  bar.hidden = false;
  document.body.dataset.player = 'true';
  playback('Connecting…');
  try {
    await audio.play();
    if (version === playbackVersion && !audio.paused) playback('On air');
  } catch (error) {
    if (version === playbackVersion && error.name !== 'AbortError') playback('Stream unavailable');
  }
}
function pause() {
  ++playbackVersion;
  audio.pause();
  playback('Paused');
}
toggle.addEventListener('click', () => {
  if (!playing) return;
  if (['On air','Connecting…','Buffering…'].includes(playbackState)) pause();
  else void tune(playing.station,playing.name,playing.url);
});
mute.addEventListener('click', () => {
  audio.muted = !audio.muted;
  mute.setAttribute('aria-pressed', String(audio.muted));
  icon(mute,audio.muted ? 'mute' : 'volume');
});
stop.addEventListener('click', () => {
  if (!playing) return;
  const origin = Array.from(stationsEl.querySelectorAll('.play')).find(b => b.dataset.station === playing.station);
  ++playbackVersion;
  playing = null;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  playback('Paused');
  bar.hidden = true;
  delete document.body.dataset.player;
  const fallback = search.disabled ? (compactLayout.matches ? country : findCountry) : search;
  (origin || fallback).focus({ preventScroll: true });
});
audio.addEventListener('playing', () => { if (playing && !audio.paused) playback('On air'); });
audio.addEventListener('waiting', () => { if (playing && !audio.paused) playback('Buffering…'); });
audio.addEventListener('ended', () => { if (playing) playback('Stream ended'); });
audio.addEventListener('error', () => { if (playing && audio.error) playback('Stream unavailable'); });

function bindCopy(node, select, selected, name) {
  const button = node.querySelector('.copy-url');
  const label = button.querySelector('span');
  const fallback = node.querySelector('.manual-copy');
  const input = fallback.querySelector('input');
  button.title = `Copy URL for ${name}`;
  button.setAttribute('aria-label', button.title);
  let resetTimer;
  function reset() {
    clearTimeout(resetTimer);
    label.textContent = 'Copy URL';
    button.setAttribute('aria-label', button.title);
    button.removeAttribute('data-copied');
    icon(button,'copy');
    fallback.hidden = true;
    input.value = '';
  }
  select?.addEventListener('change', reset);
  button.addEventListener('click', async () => {
    reset();
    const stream = selected();
    if (!stream) return;
    try {
      await navigator.clipboard.writeText(stream.url);
      if (selected() !== stream) return;
      label.textContent = 'Copied';
      button.setAttribute('aria-label', `Copied URL for ${name}`);
      button.setAttribute('data-copied', '');
      icon(button,'check');
      resetTimer = setTimeout(reset, 1800);
    } catch {
      // Insecure origins or a denied clipboard permission: expose a selectable URL.
      if (!node.isConnected || selected() !== stream) return;
      input.value = stream.url;
      fallback.hidden = false;
      input.focus();
      input.select();
    }
  });
}

function fmtStream(stream) {
  const parts = [];
  if (stream.codec) parts.push(stream.codec.toUpperCase());
  if (stream.bitrate) parts.push(`${stream.bitrate} kbps`);
  if (stream.hls && !parts.includes('HLS')) parts.push('HLS');
  return parts.join(' · ') || 'Stream';
}

const searchIndex = new WeakMap();
function searchable(station) {
  if (searchIndex.has(station)) return searchIndex.get(station);
  const text = [
    station.name,
    station.country,
    station.subdivision,
    station.type,
    ...(station.languages || []),
    ...(station.languages || []).map(languageName),
    ...(station.categories || []),
    ...(station.tags || []),
  ].filter(Boolean).join(' ').toLocaleLowerCase();
  searchIndex.set(station, text);
  return text;
}

function filteredStations() {
  const query = search.value.trim().toLocaleLowerCase();
  const wantedType = type.value;
  return current.filter((station) => {
    if (wantedType && station.type !== wantedType) return false;
    if (query && !searchable(station).includes(query)) return false;
    return true;
  });
}

function stationDetails(station) {
  const seen = new Set([country.value.toLowerCase(), countryTitle.textContent.toLocaleLowerCase()]);
  const metadata = [];
  function add(value) {
    const key = value?.toLocaleLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    metadata.push(value);
  }
  add(station.subdivision);
  station.languages?.map(languageName).forEach(add);
  add(station.type);
  const limit = metadata.length + 4;
  for (const tag of [...(station.categories || []), ...(station.tags || [])]) {
    if (metadata.length === limit) break;
    add(tag);
  }
  return metadata.join('\u00a0· ');
}

function bindStation(node, station) {
  const { name } = station;
  node.querySelector('.station-name').textContent = name;
  node.querySelector('.station-meta').textContent = stationDetails(station);
  const homepage = node.querySelector('.homepage');
  if (isHttpUrl(station.homepage)) {
    homepage.href = station.homepage;
    homepage.title = `Website for ${name}`;
    homepage.setAttribute('aria-label', homepage.title);
  } else {
    homepage.remove();
  }

  const streams = (station.streams || []).filter(stream => isHttpUrl(stream.url));
  const control = node.querySelector('.stream-control');
  const play = node.querySelector('.play');
  if (!streams.length) {
    control.textContent = 'No stream';
    node.querySelector('.copy-url').remove();
    node.querySelector('.manual-copy').remove();
    play.disabled = true;
    play.setAttribute('aria-label', `No stream for ${name}`);
    return;
  }

  const key = JSON.stringify([country.value, station.id ?? station.stationId ?? '', name, station.subdivision ?? '', streams[0].url]);
  play.dataset.station = key;
  play.dataset.name = name;
  const select = streams.length > 1 ? control.querySelector('select') : null;
  const selected = () => streams[select?.selectedIndex ?? 0];
  if (select) {
    select.setAttribute('aria-label', `Stream for ${name}`);
    streams.forEach((stream, index) => {
      select.add(new Option(`${index + 1}/${streams.length}  ${fmtStream(stream)}`, String(index)));
    });
    const previous = selectedStreams.get(station) ?? (playing?.station === key ? playing.url : null);
    select.selectedIndex = Math.max(0, streams.findIndex(stream => stream.url === previous));
    select.addEventListener('change', () => {
      selectedStreams.set(station, selected().url);
      play.dataset.stream = selected().url;
      playback(playbackState);
    });
  } else {
    control.textContent = fmtStream(streams[0]);
  }

  bindCopy(node, select, selected, name);
  play.dataset.stream = selected().url;
  play.addEventListener('click', () => {
    if (play.dataset.playing === 'true') pause();
    else void tune(key, name, selected().url);
  });
}

function render() {
  const filtered = filteredStations();
  const visible = filtered.slice(0, visibleCount);
  const fragment = document.createDocumentFragment();
  for (const [index, station] of visible.entries()) {
    const node = template.content.firstElementChild.cloneNode(true);
    bindStation(node, station);
    node.dataset.stationIndex = String(index);
    fragment.append(node);
  }
  stationsEl.replaceChildren(fragment);
  playback(playbackState);

  const shown = visible.length;
  const total = filtered.length;
  const count = `${total.toLocaleString()} ${total === 1 ? 'station' : 'stations'}`;
  const hasFilters = Boolean(search.value.trim() || type.value);
  status.textContent = total
    ? (shown < total ? `Showing ${shown.toLocaleString()} of ${count}` : count)
    : (hasFilters ? 'No stations match these filters' : 'No stations listed');
  clear.hidden = !hasFilters;
  more.hidden = shown >= total;
  more.textContent = `Show ${Math.min(PAGE_SIZE, total - shown).toLocaleString()} more`;
}

function resetAndRender() {
  visibleCount = PAGE_SIZE;
  render();
}

async function loadCountry(code) {
  countryRequest?.abort();
  countryLinks.hidden = true;
  clear.hidden = true;
  retry.hidden = true;
  if (!code) {
    current = [];
    stationsEl.replaceChildren();
    status.textContent = 'Select a country to browse stations.';
    search.disabled = true;
    type.disabled = true;
    more.hidden = true;
    return;
  }

  const request = new AbortController();
  countryRequest = request;
  const cc = code.toLowerCase();
  const url = `${API}/countries/${cc}.json`;
  status.textContent = 'Loading…';
  stationsEl.replaceChildren();
  search.disabled = true;
  type.disabled = true;
  more.hidden = true;

  try {
    const response = await fetch(url, { signal: request.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (request.signal.aborted) return;
    current = data.stations || [];
    jsonLink.href = url;
    playlistLink.href = `${PLAYLISTS}/${cc}.m3u`;
    playlistLink.hidden = !data.streamCount;
    countryLinks.hidden = false;
    search.disabled = false;
    type.disabled = false;
    resetAndRender();
  } catch (error) {
    if (request.signal.aborted) return;
    current = [];
    status.textContent = `Couldn’t load stations for ${countryName(code)}.`;
    retryLoad = () => loadCountry(code);
    retry.hidden = false;
  }
}

async function init() {
  retry.hidden = true;
  status.textContent = 'Loading stations…';
  summary.textContent = '';
  try {
    const [indexRes, countriesRes] = await Promise.all([
      fetch(`${API}/index.json`),
      fetch(`${API}/countries.json`),
    ]);
    if (!indexRes.ok || !countriesRes.ok) throw new Error('API data is not available yet');
    const index = await indexRes.json();
    const countries = await countriesRes.json();

    summary.textContent = `${index.stationCount.toLocaleString()} stations · ${index.streamCount.toLocaleString()} streams · ${index.countryCount.toLocaleString()} countries and regions`;

    const knownCountries = countries.sort((a, b) => countryName(a.code).localeCompare(countryName(b.code)));
    populateCountries(knownCountries);
    const selected = new URLSearchParams(location.search).get('country')?.toUpperCase();
    let region;
    try { region = new Intl.Locale(navigator.language).maximize().region; } catch {}
    const code = [selected, region, 'US', knownCountries[0]?.code].find(x => knownCountries.some(c => c.code === x));
    showCountry(code || '');
  } catch {
    status.textContent = 'Couldn’t load the station directory.';
    retryLoad = () => init();
    retry.hidden = false;
  }
}

country.addEventListener('change', () => chooseCountry(country.value));
clear.addEventListener('click', () => {
  search.value = '';
  type.value = '';
  resetAndRender();
  search.focus();
});
retry.addEventListener('click', () => retryLoad());
search.addEventListener('input', resetAndRender);
type.addEventListener('change', resetAndRender);
more.addEventListener('click', () => {
  const firstNew = visibleCount;
  visibleCount += PAGE_SIZE;
  render();
  const heading = stationsEl.querySelector(`[data-station-index="${firstNew}"] .station-name`);
  if (heading) { heading.tabIndex = -1; heading.focus(); }
});

init();

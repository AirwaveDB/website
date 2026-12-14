const API = 'https://raw.githubusercontent.com/AirwaveDB/api/main/v1';
const PLAYLISTS = 'https://raw.githubusercontent.com/AirwaveDB/streams/main/streams';
const PAGE_SIZE = 100;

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

let current = [];
let countryRequest;
let visibleCount = PAGE_SIZE;
let countryNames;

try {
  countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  countryNames = null;
}

function countryName(code) {
  try { return countryNames?.of(code) || code; } catch { return code; }
}

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function bindCopy(node, select, streams, name) {
  const button = node.querySelector('.copy-url');
  const fallback = node.querySelector('.manual-copy');
  const input = fallback.querySelector('input');
  button.title = `Copy stream URL for ${name}`;
  let resetTimer;
  function reset() {
    clearTimeout(resetTimer);
    button.textContent = 'Copy URL';
    fallback.hidden = true;
    input.value = '';
  }
  select.addEventListener('change', reset);
  button.addEventListener('click', async () => {
    reset();
    const stream = streams[select.selectedIndex];
    if (!stream) return;
    try {
      await navigator.clipboard.writeText(stream.url);
      if (streams[select.selectedIndex] !== stream) return;
      button.textContent = 'Copied';
      resetTimer = setTimeout(reset, 1800);
    } catch {
      // Insecure origins or a denied clipboard permission: expose a selectable URL.
      if (!node.isConnected || streams[select.selectedIndex] !== stream) return;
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
  if (stream.hls) parts.push('HLS');
  return parts.join(' · ') || 'Stream';
}

function searchable(station) {
  return [
    station.name,
    station.country,
    station.subdivision,
    station.type,
    ...(station.languages || []),
    ...(station.categories || []),
    ...(station.tags || []),
  ].filter(Boolean).join(' ').toLocaleLowerCase();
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

function render() {
  const filtered = filteredStations();
  const visible = filtered.slice(0, visibleCount);

  stationsEl.replaceChildren();
  const fragment = document.createDocumentFragment();

  for (const station of visible) {
    const node = template.content.firstElementChild.cloneNode(true);
    node.querySelector('.station-name').textContent = station.name;
    const streams = (station.streams || []).filter(stream => isHttpUrl(stream.url));

    const typeEl = node.querySelector('.station-type');
    if (station.type) typeEl.textContent = station.type;
    else typeEl.remove();

    const meta = [];
    if (station.subdivision) meta.push(station.subdivision);
    if (station.languages?.length) meta.push(station.languages.join(', '));
    meta.push(`${streams.length} stream${streams.length === 1 ? '' : 's'}`);
    node.querySelector('.station-meta').textContent = meta.join(' · ');

    const tags = node.querySelector('.station-tags');
    const tagValues = [...new Set([...(station.categories || []), ...(station.tags || [])])].slice(0, 8);
    for (const value of tagValues) {
      const span = document.createElement('span');
      span.textContent = value;
      tags.append(span);
    }

    const homepage = node.querySelector('.homepage');
    if (isHttpUrl(station.homepage)) homepage.href = station.homepage;
    else homepage.remove();

    const select = node.querySelector('.stream-select');
    const player = node.querySelector('.player');
    const play = node.querySelector('.play');

    if (!streams.length) {
      select.remove();
      node.querySelector('.copy-url').remove();
      node.querySelector('.manual-copy').remove();
      play.disabled = true;
      play.textContent = 'No stream';
      player.remove();
    } else {
      streams.forEach((stream, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = streams.length > 1 ? `${index + 1}. ${fmtStream(stream)}` : fmtStream(stream);
        select.append(option);
      });

      select.setAttribute('aria-label', `Stream for ${station.name}`);
      bindCopy(node, select, streams, station.name);
      select.addEventListener('change', () => {
        if (!player.hasAttribute('src')) return;
        player.pause();
        player.removeAttribute('src');
        player.load();
        play.textContent = 'Play';
      });
      play.addEventListener('click', async () => {
        const stream = streams[Number(select.value) || 0];
        if (!stream) return;
        if (player.src !== stream.url) player.src = stream.url;
        try {
          await player.play();
          play.textContent = 'Playing';
        } catch (error) {
          if (error.name !== 'AbortError') play.textContent = 'Failed';
        }
      });
      player.addEventListener('pause', () => { if (!player.ended) play.textContent = 'Play'; });
      player.addEventListener('error', () => { play.textContent = 'Failed'; });
    }

    fragment.append(node);
  }

  stationsEl.append(fragment);

  const shown = visible.length;
  status.textContent = filtered.length
    ? `Showing ${shown.toLocaleString()} of ${filtered.length.toLocaleString()} station${filtered.length === 1 ? '' : 's'}`
    : 'No stations match these filters';

  more.hidden = shown >= filtered.length;
  more.textContent = `Show ${Math.min(PAGE_SIZE, filtered.length - shown).toLocaleString()} more`;
}

function resetAndRender() {
  visibleCount = PAGE_SIZE;
  render();
}

async function loadCountry(code) {
  countryRequest?.abort();
  countryLinks.hidden = true;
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
    status.textContent = `Failed to load ${code}: ${error.message}`;
  }
}

async function init() {
  try {
    const [indexRes, countriesRes] = await Promise.all([
      fetch(`${API}/index.json`),
      fetch(`${API}/countries.json`),
    ]);
    if (!indexRes.ok || !countriesRes.ok) throw new Error('API data is not available yet');
    const index = await indexRes.json();
    const countries = await countriesRes.json();

    summary.textContent = `${index.stationCount.toLocaleString()} stations · ${index.streamCount.toLocaleString()} streams · ${index.countryCount.toLocaleString()} countries and regions`;

    for (const item of countries.sort((a, b) => countryName(a.code).localeCompare(countryName(b.code)))) {
      const option = document.createElement('option');
      option.value = item.code;
      option.textContent = `${countryName(item.code)} (${item.stationCount.toLocaleString()})`;
      country.append(option);
    }
    country.disabled = false;
  } catch (error) {
    summary.textContent = error.message;
  }
}

country.addEventListener('change', () => loadCountry(country.value));
search.addEventListener('input', resetAndRender);
type.addEventListener('change', resetAndRender);
more.addEventListener('click', () => {
  visibleCount += PAGE_SIZE;
  render();
});

init();

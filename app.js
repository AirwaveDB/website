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
let knownCountries = [];
let retryLoad = () => init();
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

function icon(element, id) {
  element.querySelector('svg use')?.setAttribute('href', `lucide.svg#${id}`);
}

function playback(state) {
  playbackState = state;
  const busy = state === 'On air' || state === 'Connecting…' || state === 'Buffering…';
  playerStatus.textContent = state;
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
  if (playing?.url !== url) audio.src = url;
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
  (origin || (!search.disabled ? search : country)).focus({preventScroll:true});
});
audio.addEventListener('playing', () => { if (playing && !audio.paused) playback('On air'); });
audio.addEventListener('waiting', () => { if (playing && !audio.paused) playback('Buffering…'); });
audio.addEventListener('ended', () => { if (playing) playback('Stream ended'); });
audio.addEventListener('error', () => { if (playing && audio.error) playback('Stream unavailable'); });

function bindCopy(node, select, streams, name) {
  const button = node.querySelector('.copy-url');
  const label = button.querySelector('span');
  const fallback = node.querySelector('.manual-copy');
  const input = fallback.querySelector('input');
  button.title = `Copy stream URL for ${name}`;
  let resetTimer;
  function reset() {
    clearTimeout(resetTimer);
    label.textContent = 'Copy URL';
    icon(button,'link');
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
      label.textContent = 'Copied';
      icon(button,'check');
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

  for (const [index, station] of visible.entries()) {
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
    const tagValues = [...new Set([...(station.categories || []), ...(station.tags || [])])].slice(0, 4);
    for (const value of tagValues) {
      const span = document.createElement('span');
      span.textContent = value;
      tags.append(span);
    }

    const homepage = node.querySelector('.homepage');
    if (isHttpUrl(station.homepage)) { homepage.href = station.homepage; homepage.title = `Website for ${station.name}`; }
    else homepage.remove();

    const select = node.querySelector('.stream-select');
    const play = node.querySelector('.play');

    if (!streams.length) {
      select.closest('.stream-control').remove();
      node.querySelector('.copy-url').remove();
      node.querySelector('.manual-copy').remove();
      play.disabled = true;
      play.querySelector('span').textContent = 'No stream';
    } else {
      streams.forEach((stream, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = streams.length > 1 ? `${index + 1}. ${fmtStream(stream)}` : fmtStream(stream);
        select.append(option);
      });

      select.setAttribute('aria-label', `Stream for ${station.name}`);
      bindCopy(node, select, streams, station.name);
      const stationKey = JSON.stringify([country.value,station.id ?? station.stationId ?? '',station.name,station.subdivision ?? '',streams[0].url]);
      play.dataset.station = stationKey;
      play.dataset.name = station.name;
      const syncStream = () => {
        play.dataset.stream = streams[select.selectedIndex]?.url ?? '';
        playback(playbackState);
      };
      play.dataset.stream = streams[0].url;
      select.addEventListener('change',syncStream);
      play.addEventListener('click', () => {
        const url = streams[select.selectedIndex]?.url;
        if (!url) return;
        if (play.dataset.playing === 'true') pause();
        else void tune(stationKey,station.name,url);
      });
    }

    node.dataset.stationIndex = String(index);
    fragment.append(node);
  }

  stationsEl.append(fragment);
  playback(playbackState);

  const shown = visible.length;
  status.textContent = filtered.length
    ? `${countryName(country.value)} · ${filtered.length.toLocaleString()} station${filtered.length === 1 ? '' : 's'}${shown < filtered.length ? ' · Showing ' + shown.toLocaleString() : ''}`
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
  try {
    const [indexRes, countriesRes] = await Promise.all([
      fetch(`${API}/index.json`),
      fetch(`${API}/countries.json`),
    ]);
    if (!indexRes.ok || !countriesRes.ok) throw new Error('API data is not available yet');
    const index = await indexRes.json();
    const countries = await countriesRes.json();

    summary.textContent = `${index.stationCount.toLocaleString()} stations · ${index.streamCount.toLocaleString()} streams · ${index.countryCount.toLocaleString()} countries and regions`;

    knownCountries = countries;
    country.options.length = 1;
    for (const item of countries.sort((a, b) => countryName(a.code).localeCompare(countryName(b.code)))) {
      const option = document.createElement('option');
      option.value = item.code;
      option.textContent = `${countryName(item.code)} (${item.stationCount.toLocaleString()})`;
      country.append(option);
    }
    country.disabled = false;
    const selected = new URLSearchParams(location.search).get('country')?.toUpperCase();
    let region;
    try { region = new Intl.Locale(navigator.language).maximize().region; } catch {}
    const code = [selected, region, 'US', knownCountries[0]?.code].find(x => knownCountries.some(c => c.code === x));
    if (code) country.value = code;
    void loadCountry(country.value);
  } catch {
    summary.textContent = 'Directory temporarily unavailable';
    status.textContent = 'Couldn’t load the station directory.';
    retryLoad = () => init();
    retry.hidden = false;
  }
}

country.addEventListener('change', () => {
  const url = new URL(location.href);
  if (country.value) url.searchParams.set('country',country.value.toLowerCase());
  else url.searchParams.delete('country');
  history.replaceState(null,'',url);
  void loadCountry(country.value);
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

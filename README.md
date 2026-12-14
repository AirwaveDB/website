# AirwaveDB browser

[Open the radio browser](https://airwavedb.riyo.me/), choose a country, filter stations by name, tag or type, and select a stream. **Copy URL** copies the selected endpoint without starting playback. If the browser blocks clipboard access, a selectable address appears instead.

[Country playlists and JSON](https://github.com/AirwaveDB/.github/blob/main/COUNTRIES.md) · [API guide](https://github.com/AirwaveDB/api#get-stream-urls) · [Japan playlist](https://raw.githubusercontent.com/AirwaveDB/streams/main/streams/jp.m3u)

## Run locally

From the repository root, start any static HTTP server. For example:

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Open [http://127.0.0.1:8080/](http://127.0.0.1:8080/). No build, API key or package install is needed. The site loads public [index and country files](https://github.com/AirwaveDB/api#public-files) from GitHub, so it needs internet access.

## Playback and export

- Choose a stream before pressing **Play** or **Copy URL**. Some stations have several codecs or bitrates. If playback fails, try another endpoint or open the copied URL in a compatible player.
- **M3U playlist** links to all streams for the selected country, regardless of search filters. Copy the link into your player's network stream dialog. **Station JSON** links to the corresponding API data.
- The browser connects directly to the broadcaster. Availability varies by region, and some browsers cannot play HLS or HTTP-only streams on an HTTPS page. AirwaveDB does not relay or rebroadcast audio.

## Hosting and checks

Serve `index.html`, `app.js`, `styles.css` and `lucide.svg` together. All local asset paths are relative, so a project subdirectory works. Use HTTPS for clipboard support outside localhost.

The [validation workflow](.github/workflows/validate.yml) checks JavaScript syntax and required HTML hooks on pull requests and pushes to `main`. Before publishing, test selecting a country, changing streams, copying a URL and opening the playlist link.

## License

[MIT](LICENSE) covers the website code. See the [data notice](https://github.com/AirwaveDB/database/blob/main/NOTICE.md) for directory data and broadcaster rights.

UI icons come from [Lucide](https://lucide.dev/) (lucide-react 0.544.0). The site serves the small SVG subset locally and does not load an icon CDN. See [LICENSE-lucide](LICENSE-lucide).

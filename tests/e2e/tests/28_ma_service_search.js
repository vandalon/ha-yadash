// Service-scoped Music Assistant search with merged library and direct results.
const path = require("node:path");
const root = path.resolve(__dirname, "../../../custom_components/yadash");

module.exports = { name: "ma-service-search", viewports: ["desktop"], async run(t, browser) {
  const page = await browser.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.route("**/*", route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
      : route.abort());
    await page.goto("http://yadash.test/");
    await page.addScriptTag({ path: path.join(root, "cards/sonos_cards/frontend/sonos-favorites.js") });
    const result = await page.evaluate(async () => {
      const card = document.createElement("sonos-favorites");
      const entity = "media_player.ma_speaker", spotify = "spotify--account", apple = "apple_music--account";
      card._c = { mass: true, entity };
      const requests = [], services = [];
      const hass = { states: { [entity]: { attributes: { active_queue: "queue" } } }, async callService(domain, service, data) { services.push(data); } };
      card._h = hass;
      card._source = { config: card._c, hass, cache: { domains: new Map() } };
      card._sv = "all";
      card._st = "artist";
      card._q = "Underworld";
      card._pd = ["apple_music", "spotify"];
      card._pi = [{ id: spotify, d: "spotify" }, { id: apple, d: "apple_music" }];
      card._fillArt = () => {};
      card._sonos = () => "media_player.speaker";
      card._playScope = () => ({ current: () => true, active: () => true, song() {} });
      let native = 0;
      card._native = async () => { native++; return false; };
      const mapping = (p, d, id, available = true) => ({ provider_instance: p, provider_domain: d, item_id: id, available });
      const media = (kind, provider, id, name, maps = []) => ({ uri: provider + "://" + kind + "/" + id, provider, item_id: id, name, provider_mappings: maps });
      const sm = id => mapping(spotify, "spotify", id), am = id => mapping(apple, "apple_music", id);
      const artist = media("artist", "library", "1", "Underworld", [am("101"), sm("sp-artist")]);
      const direct = media("artist", spotify, "sp-artist", "Underworld", [sm("sp-artist")]);
      const appleOnly = media("artist", apple, "102", "Apple only", [am("102")]);
      const unavailable = media("artist", spotify, "sp-off", "Unavailable", [mapping(spotify, "spotify", "sp-off", false)]);
      const album = media("album", "library", "2", "Dubnobasswithmyheadman", [am("201"), sm("sp-album")]);
      const track = media("track", "library", "3", "Dark & Long", [am("301"), sm("sp-track")]);
      const playlist = media("playlist", "library", "4", "Underworld mix", [am("401"), sm("sp-playlist")]);
      const appleTrack = media("track", apple, "302", "Apple track", [am("302")]);
      const profile = (id, name) => media("artist", spotify, id, name, [sm(id)]);
      const sameName = [profile("sp-other", "Underworld"), profile("sp-caps", "UNDERWORLD"),
        profile("sp-other2", "Underworld"), profile("sp-other3", "UnderWorld"), profile("sp-other4", "Underworld")];
      const broadArtists = [...sameName, profile("sp-fuzzy", "Underworld Orchestra"), appleOnly];
      const unlinked = media("artist", "library", "66", "Underworld", [am("106")]);
      let includeDirect = false, ambiguousSearch = false;
      card._ma = async (command, args) => {
        requests.push({ command, args });
        if (command === "music/search") {
          if (ambiguousSearch) return { artists: [...broadArtists, ...(args.providers.includes("library") ? [unlinked, artist] : [])] };
          if (args.media_types[0] === "artist") return { artists: [artist, appleOnly, unavailable, ...(includeDirect ? [direct] : [])] };
          if (args.media_types[0] === "album") return { artists: [artist] };
          if (args.media_types[0] === "track") return { tracks: [track, appleTrack] };
          if (args.media_types[0] === "playlist") return { playlists: [playlist] };
        }
        if (command === "music/artists/library_items") return [artist, appleOnly, unavailable];
        if (command === "music/artists/artist_albums") {
          if (ambiguousSearch && args.item_id !== direct.item_id) {
            return [media("album", spotify, args.item_id, "Release by " + args.item_id, [sm(args.item_id)])];
          }
          return [album];
        }
        if (command === "music/artists/artist_tracks" || command === "music/artists/top_tracks") return [track, appleTrack];
        if (command === "music/albums/album_tracks" || command === "music/playlists/playlist_tracks") return [track, appleTrack];
        if (command === "music/item_by_uri") return track;
        return [];
      };
      card._root = card.attachShadow({ mode: "open" });
      card._sShell();
      const r = card._root;
      const flush = () => new Promise(resolve => setTimeout(resolve, 0));
      const click = async selector => { r.querySelector(selector)?.click(); await flush(); };
      const badges = () => [...r.querySelectorAll("#res .sb")].map(x => x.textContent);
      const tiles = () => [...r.querySelectorAll("#res .t > span")].map(x => x.textContent);
      const uri = (kind, id) => spotify + "://" + kind + "/" + id;
      const last = command => requests.filter(c => c.command === command).at(-1)?.args;
      const queued = () => last("player_queues/play_media");
      const scoped = command => {
        const calls = requests.filter(x => x.command === command);
        return calls.length > 0 && calls.every(x => x.args.provider_instance_id_or_domain === spotify);
      };

      await card._doSearch();
      const all = !last("music/search").providers && tiles().includes("Apple only") && tiles().includes("Underworld");
      requests.length = 0;
      await click('[data-v="spotify"]');
      const search = last("music/search")?.providers?.join() === "spotify,library";
      const actualBadge = badges()[0], artistBadge = tiles().join() === "Underworld" && actualBadge === "MA: Spotify";
      includeDirect = true;
      await card._doSearch(true);
      const deduped = tiles().join() === "Underworld" && badges().join() === "MA: Spotify";
      await click("#res .t .p");
      const artistPlay = queued()?.media.join() === uri("track", "sp-track") && scoped("music/artists/artist_tracks");
      await click("#res .t");
      const artistBrowse = scoped("music/artists/artist_albums") && badges().every(b => b === "MA: Spotify") && tiles().some(x => x.startsWith(album.name));
      await click("#res .t:not(.pm) .p");
      const topSongs = scoped("music/artists/top_tracks") && queued()?.media.join() === uri("track", "sp-track");
      await click("#res .t.pm");
      const albumBrowse = scoped("music/albums/album_tracks") && tiles().join() === "Play now,Dark & Long";
      await click("#res .t.pl");
      const albumPlay = services.at(-1)?.media_content_id === uri("album", "sp-album");
      await click("#res .t:not(.pl)");
      const albumStart = queued()?.media.join() === uri("album", "sp-album") && queued()?.start_item === uri("track", "sp-track");

      card._nav = [];
      card._st = "album";
      await card._doSearch();
      const albumSearch = scoped("music/artists/artist_albums") && badges().join() === "MA: Spotify";
      await click("#res .po");
      await click('[data-o="next"]');
      const options = queued()?.media.join() === uri("album", "sp-album") && queued()?.option === "next";
      card._st = "track";
      await card._doSearch();
      await click("#res .t");
      const trackPlay = last("music/search")?.providers?.join() === "spotify"
        && tiles().join() === "Dark & Long" && services.at(-1)?.media_content_id === uri("track", "sp-track");
      card._st = "playlist";
      await card._doSearch();
      await click("#res .t");
      const playlistBrowse = scoped("music/playlists/playlist_tracks") && tiles().join() === "Play now,Dark & Long";
      await click("#res .t.pl");
      const playlistPlay = services.at(-1)?.media_content_id === uri("playlist", "sp-playlist");
      await click("#res .t:not(.pl)");
      const playlistStart = queued()?.media.join() === uri("playlist", "sp-playlist") && queued()?.start_item === uri("track", "sp-track");
      card._q = "";
      card._st = "artist";
      await card._doSearch();
      const library = tiles().join() === "Underworld" && badges().join() === "MA: Spotify";
      await click('[data-v="all"]');
      const clearLibrary = !tiles().length;

      ambiguousSearch = true;
      card._q = "Underworld";
      await click('[data-v="spotify"]');
      const identity = tiles().join("|") === [artist, ...broadArtists.slice(0, 6)].map(x => x.name).join("|")
        && badges().length === 7 && badges().every(b => b === "MA: Spotify");
      await click("#res .t[data-i='0'] .p");
      const linkedArtistPlay = last("music/artists/artist_tracks")?.item_id === direct.item_id
        && queued()?.media.join() === uri("track", "sp-track");
      await click("#res .t[data-i='0']");
      const distinctDiscography = last("music/artists/artist_albums")?.item_id === direct.item_id
        && tiles().some(x => x.startsWith(album.name));
      requests.length = 0;
      card._nav = [];
      await click('[data-k="album"]');
      const lookedUp = requests.filter(x => x.command === "music/artists/artist_albums").map(x => x.args.item_id);
      const exactDiscographies = lookedUp.join() === [direct, ...sameName.slice(0, 4)].map(x => x.item_id).join()
        && scoped("music/artists/artist_albums") && tiles().some(x => x.startsWith(album.name));
      return { checks: { all, search, artistBadge, deduped, artistPlay, artistBrowse, topSongs, albumBrowse, albumPlay, albumStart, albumSearch, options, trackPlay, playlistBrowse, playlistPlay, playlistStart, library, clearLibrary, identity, linkedArtistPlay, distinctDiscography, exactDiscographies, noNativeApple: native === 0 }, actualBadge };
    });
    if (errors.length) throw new Error(errors.join("; "));
    for (const [check, passed] of Object.entries(result.checks)) t.ok(passed, "Music Assistant selected service: " + check, check === "artistBadge" ? result.actualBadge : undefined);
  } finally { await page.close(); }
} };

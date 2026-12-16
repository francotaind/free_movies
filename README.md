# Obit Movies

A static movie and series site with a streaming-service layout: browse, watch, and pick up where you left off. It is plain
HTML, CSS and JavaScript with no build step, so it runs on GitHub Pages as is.

- **Catalogue**: titles, artwork, cast and episode lists come from [TMDB](https://www.themoviedb.org/), fetched by the visitor's browser.
- **Player**: [VidSrc](https://vsembed.ru/vidsrc/docs/) embeds by default, with [VidCore](https://vidcore.org) as an ad-free extra server and [2Embed](https://www.2embed.cc) (two domains) as further backups. This site hosts no video.
- **Watch history**: saved in the visitor's browser, and in their account when signed in (Supabase), so it follows them across devices.

## What's on the site

- **Home:** a featured title whose trailer plays silently after a few seconds (with a sound button),
  then rows: Continue watching, My List, Top 10 series and movies today, Trending, Just added and more.
- **Cards:** wide artwork. Resting the pointer on one opens a larger preview with Play, Add to My
  List and More info, plus rating, year and genres.
- **Details pop-up:** clicking a card opens its details over the current page, with the trailer,
  IMDb rating, cast, genres, episodes by season and "More like this". The address gains
  `?title=movie-603`, so Back closes it and the link can be shared.
- **My List:** save titles with +; they get a row on the home page and their own page.
- **Full-screen player:** the watch page is just the video with a slim bar for back, episodes,
  next episode and server.
- **Series and Movies pages:** a Filter button opens a panel for type, genre, country, year, rating,
  length and language, sorted by Most favorite, Latest release, Recent update, Most rated or Top IMDb.
- **Top IMDb:** the 250 best-rated series and movies.

## Channels, film series, anime

- **Channels & apps**: the streaming services available in the viewer's country (TMDB's watch-provider
  data, from JustWatch), on the home page and at `#/channels`. Each channel page (`#/channel/8-netflix`)
  has Movies and Series tabs with popular, newest, top-rated and genre rows; "See all" opens the normal
  list with the service as a removable filter (`#/movies?provider=8`). The country is guessed from the
  browser's language and can be changed with the Country menu (saved in this browser). Playback still
  uses the site's own servers.
- **Watch in order**: film series (`js/collections.js`) with each film in release order, a count of the
  ones you've watched and a button for the next one. The list of series is kept in that file; each is a
  TMDB collection id, looked up by name if the id ever stops matching.
- **New releases** (out to stream or buy in the last two months) and **Coming soon** rows on the home page.
- **Anime** (`#/anime`): Japanese animation series and films, popular, airing now, new and top rated.

## Accounts (Supabase)

Visitors can create an account (email and password) so their watch history and My List follow
them across devices. Without an account everything still works and is saved in the browser.

- **Where it's stored:** the Supabase project `obit-movies`, tables `watch_history` and `my_list`.
  Row-level security lets each signed-in user read and change only their own rows; signed-out
  visitors can't read anything. The URL and publishable key in `js/config.js` are public by design.
- **How syncing works:** the browser copy stays the one pages read. Changes go up a few seconds
  after they happen (and straight away when the tab closes); other devices' changes come in on
  sign-in, every 90 seconds while the site is open, when you return to the tab, and just before
  a video starts. Newer copies win, and a playback position is judged on its own timestamp, so
  opening a title on a device with an old copy can't undo newer progress. Removals are kept as
  tombstones so they reach every device.
- **First sign-in:** anything watched or saved as a guest on that device moves into the account.
- **Signing out:** saves anything waiting, then clears that browser's copy.
- The Supabase library is bundled in `js/vendor/supabase.js` and only loads for people who sign in.

**One-time setup in the Supabase dashboard** (Authentication → URL Configuration): set **Site URL**
to `https://francotaind.github.io/free_movies/` and add the same address to **Redirect URLs**, so
confirmation and password-reset emails link back to the site. Supabase's built-in email service
only sends a few emails an hour; for real traffic, add your own SMTP under Authentication → Emails.

## Put it on GitHub Pages

1. On GitHub, open the repository's **Settings**, then **Pages**.
2. Under "Build and deployment", choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. After a minute the site is at `https://<your-username>.github.io/free_movies/`.

On GitHub's free plan the repository must be public for Pages to work.

## Run it locally

```bash
python3 -m http.server 8000    # then open http://localhost:8000
npm test                       # unit tests; needs Node 20+, nothing to install
```

It has to be served over HTTP; opening `index.html` straight from disk won't load the scripts.

## How resume works

1. The watch page loads the VidSrc player in an iframe (`/embed/movie/{tmdb_id}` or
   `/embed/tv/{tmdb_id}/{season}/{episode}`).
2. While it plays, the player posts `PLAYER_EVENT` messages (status, position, duration) to the
   page. `js/player.js` saves each one to the watch history.
3. Next time, the page adds `?startAt=<seconds>` to the player URL so it opens where you stopped.
   "Start from the beginning" clears the saved position.
4. A title past 92% counts as watched. A finished episode puts the next one in "Continue watching".

**Autoplay to the next episode** (on by default, with an Autoplay switch in the player bar): on
VidSrc servers the player goes on to the next episode itself (`autonext=1`), in the same player, so
there's no Play button to press again. The page follows it, updating the address, the title bar,
the episodes panel and the watch history. If the player stays put for 15 seconds after an episode
ends, an "Up next" countdown loads the next episode instead. VidCore has no autonext, so there the
countdown is always used.

On the VidCore server, step 2 is limited: VidCore only reports play, pause and end, not the
position. The page still opens VidCore at your saved place and marks titles watched when they end,
but it can't update where you stopped. Switch back to a VidSrc server to keep saving your place.

## Filters and sorting

The Series and Movies pages have a Filter button. Choices are applied together with "Apply filters"
and kept in the page address (for example `#/series?genre=80&country=KR&sort=latest`), so a filtered
list can be bookmarked or shared.

| Sort | What it does |
| --- | --- |
| Most favorite | TMDB popularity (the default) |
| Latest release | Newest release or first-air date, up to today, with at least 10 votes |
| Recent update | What VidSrc added most recently: new movies, or series with new episodes. Filters are checked against each title, a page of VidSrc's list at a time |
| Most rated | Most votes on TMDB |
| Top IMDb | Highest rated among well-voted titles (1,000+ votes for movies, 300+ for series), with each card's IMDb rating shown |

A minimum rating also requires enough votes (100 for movies, 50 for series). Options are in
`js/filters.js`.

## Top IMDb series and movies

The **Top IMDb** page has two lists, series (`#/top`) and movies (`#/top/movies`). Each ranks the 400
most-rated titles of its kind on TMDB (news and talk shows left out of series) by an overall score
out of 100:

- **80% rating**: the IMDb rating where VidSrc's info endpoint has one, otherwise TMDB's, pulled
  toward the average when a title has few votes (series need 1,000 votes to count fully, movies 3,000) (the weighted-rating method IMDb describes for its
  own Top 250), so a 9.6 from 40 votes doesn't outrank an 8.9 from 20,000.
- **20% popularity**: TMDB's current popularity, on a log scale.

Titles VidSrc doesn't have are left out, since they can't be played here. Viewers can re-sort by
rating, number of ratings or popularity. The list is built in the visitor's browser and cached
there for a day. Rating counts are TMDB's, because there's no free IMDb API a browser can call.
Tune the weights in `js/top.js`.

## Where VidSrc is used

| VidSrc API | Used for |
| --- | --- |
| `/embed/movie/{id}`, `/embed/tv/{id}/{s}/{e}` | The player |
| `startAt`, `autoplay`, `autonext` parameters | Resume, and letting this site handle "next episode" |
| `PLAYER_EVENT` messages | Saving progress, marking titles watched, the up-next countdown |
| `/movies/latest/page-1.json` | The "Just added" row on the home page (left out if the browser can't read the feed) |
| `/info/{movie\|tv}/{id}.json` | The quality badge on title pages, a warning when a title is missing, and IMDb ratings for the Top 250 |

## Settings

Everything is in `js/config.js`:

- `TMDB_API_KEY`: sent from the visitor's browser, so anyone can read it. Use a key made for this site.
- `VIDSRC_MIRRORS`: VidSrc player hosts. The first is the default; viewers can switch on the watch
  page. If one is blocked where you are, put another first.
- `VIDCORE_HOST`, `TWOEMBED_HOSTS` and `SERVERS`: the full Server menu. 2Embed can't resume or report progress at all, so it only records that you opened a title. Remove VidCore from
  `SERVERS` to hide it.

## Files

| Path | What it does |
| --- | --- |
| `index.html` | The page shell. Every page lives behind a `#/` address. |
| `js/app.js` | Router |
| `js/views.js` | One function per page |
| `js/browse.js`, `js/filters.js` | Series and Movies pages, filter panel |
| `js/title.js`, `js/modal.js` | Title details and the pop-up |
| `js/ui.js`, `js/preview.js` | Cards, rows, hover previews |
| `js/trailer.js` | Silent trailers in the hero and pop-up |
| `js/mylist.js` | My List in `localStorage` |
| `js/account.js`, `js/accountViews.js` | Sign-in, sign-up, password reset |
| `js/sync.js`, `js/changes.js` | Syncing history and My List with the account |
| `js/player.js` | Player loading, progress saving, resume, up next |
| `js/store.js` | Watch history in `localStorage` |
| `js/top.js` | Top 250 ranking |
| `js/channels.js`, `js/collections.js`, `js/explore.js` | Channels, Watch in order, new releases, coming soon, anime |
| `js/rotate.js` | Turning a phone sideways gives the video the whole screen |
| `js/servers.js` | Server menu, player URLs for VidSrc, VidCore and 2Embed |
| `js/tmdb.js`, `js/vidsrc.js` | TMDB client; VidSrc's latest feed and title info |
| `css/app.css`, `fonts/` | Styles and the self-hosted Archivo font (SIL Open Font License) |

## Android app

`android/` is a small Android app that opens the live site full screen, so site changes reach it
without a new install. On top of the site it adds true full-screen video (turned sideways on
phones), blocks the players' pop-ups and ad redirects, keeps the screen on while a video page is
open, sends Back through the site's own history, and shows a Try again screen when offline.

GitHub builds it (`.github/workflows/android.yml`) whenever `android/` changes. Builds on `main`
are published as a release, so the newest APK is always at
`https://github.com/francotaind/free_movies/releases/latest/download/ObitMovies.apk`.
To sign every build with the same key (needed for updates to install over the old version), add
the repository secrets listed at the top of the workflow file.

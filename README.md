# Studlab

A free toolbench for Roblox. Look up any profile, experience, item or community from a username, ID or link; inspect, preview and export asset files; convert stored unions back into Studio models; and run your own experience through Roblox Open Cloud. It needs no sign-in, there's nothing to install, and it works in any browser.

**[Open Studlab →](https://maximum9000.github.io/studlab/)**

## What it does

### Lookups

Type or paste a username, ID or any Roblox link into the search bar. You can also paste anywhere on the page, or press `/` to jump to the search bar.

| Lookup | What you get |
|---|---|
| **Profiles** | Display name and username, join date and account age, ban status, friends, followers and following, communities with roles, public creations with total visits and live players, favorite experiences, the avatar render (save it as PNG), body colors and scales, what they're wearing, saved outfits, past usernames, and whether their inventory is public |
| **Experiences** | Live players, visits, favorites, rating, server size, created and updated dates, genre, thumbnails (click one to save it), **game passes** with what buying all of them costs, **developer products**, **badges** with rarity and award counts (sortable), and every **place** in the universe, plus a Play button |
| **Items** | Price, lowest resale, recent average price (RAP), sales, copies, favorites, a **resale price history chart** for limiteds, bundle contents, and copy buttons for the ID and `rbxassetid://` |
| **Communities** | Owner, members, shout, **members per role**, and every public experience with total visits |

Every lookup can be pinned to the home page, exported as JSON, or opened on Roblox. Recent lookups are listed on the home page too.

### Explore

- **Charts:** every chart Roblox publishes, by device and country, with filters for name, genre and maturity, a "hidden gems" list (at least 90% liked, fewer than 3,000 playing), and a random pick.
- **Catalog search:** category, type, price range, creator, limited only, and off-sale items.
- **Compare:** two accounts side by side, with shared communities, favorites and worn items.
- **Trade calculator:** both sides of a trade by recent average price, with Robux counted after the 30% fee and a warning when an item's average looks inflated.
- **Robux calculator:** price to earnings and back, and Developer Exchange estimates.
- **Roblox status:** service health, current versions, and the newest builds.

### Tools

- **Union converter:** turns PartOperationAsset (SolidModel) files back into UnionOperations. It reads the size exactly from the mesh, carries over collision data, can save the source parts, packs many unions into one model, and can convert a whole folder at once. Everything happens in your browser.
- **Bulk download:** paste asset IDs or an asset list and open every union's download. Then convert your Downloads folder in one go.
- **Place downloader:** download any version of an uncopylocked place (or one you can edit) as a `.rbxl` file, from a place ID or game link. It shows the place's creator, dates and whether it's copylocked, opens a range of versions at once, and copies download links. The downloads use Roblox's own download link and your Roblox sign-in, like [Gev's Uncopylocked Place Downloader](https://gevcreates.com/rblxplacedl/). With Open Cloud connected, Studlab can also download places itself with proper file names (`Crossroads v12.rbxl`), open them in the inspector, and count how many versions a place has.
- **Link toolkit:** pulls every Roblox link, `rbxassetid` and ID out of any text and sorts them by type. You can copy them as IDs, `rbxassetid://` or links, save them as CSV, or send them to Bulk download.

### What each lookup shows

Lookups load the main page first, then fill in more sections on their own.

- **Banned accounts:** Roblox hides their profile page, but Studlab still shows the experiences they made, every favorite, what they last wore, communities and items for sale, with a note about what's left. An account that still follows people is flagged as possibly deactivated by its owner. Erased accounts show their name when Roblox still has it.
- **Every lookup:** a private note, and what changed since you last looked (both saved only in your browser).
- **Profiles:** creator stats, chat color, official community badges, outfit contents, the price of the avatar, a "do they own it?" check, community filters, online status (and which experience, when public), social links, verified badge, limited items with total RAP, an inventory browser by item type, and bundles owned. Usernames are matched exactly when possible.
- **Experiences:** social links (Discord, YouTube, X, Twitch, TikTok, Roblox communities and more, found in the description; with Open Cloud, the official links for experiences you manage), events, maturity rating, trailers and image descriptions, a live server browser (when your proxy allows it; sort by players, ping or FPS, hide full servers, join the emptiest or a random one, rejoin recent ones), archived status, paid access, private servers, copylock status with a link to the place downloader, and similar experiences.
- **Items:** price history by period with daily sales, resale attributes, more from the creator, "does someone own this?", bundles the item is part of, owners of limited items when Roblox shows them (it now hides most owners from visitors who aren't signed in), and a "Download & inspect" button.
- **Communities:** creation date, past names, items for sale, allies and enemies, and members by role, marking accounts that wear an identical avatar.

With Open Cloud connected, lookups also show what your key can see:
- **Profiles:** ID/age check status, Premium, language and badges. The ID/age check needs a key with the `user.advanced:read` permission, and Roblox may only share it for some accounts. Roblox doesn't publish whether someone completed the facial age check.
- **Experiences you manage:** the official social links, age rating, devices, voice chat, private server price, data store and ban counts, and buttons into the Open Cloud tools.
- **Items:** downloading the file into the inspector.
- **Communities:** the member list with roles.

### Inspect

Drop files anywhere on these pages. Nothing is uploaded: everything is read in your browser.

- **Asset inspector:** tells you what a file really is (even with no extension, straight from Roblox) and shows it: images, audio and video play, JSON and scripts are readable, and models open as an instance tree with every property. You can save a script's source, see SHA-256 hashes, and send files on to the viewers or the union converter. With Open Cloud connected, it can also fetch assets by ID.
- **3D viewer:** Roblox `.mesh` files (versions 1 to 7, except Draco-compressed ones), union assets and unions inside models, whole `.rbxm`/`.rbxmx` models with parts, and OBJ files. Orbit, pan, zoom, fly mode, wireframe, grid and spin; hide individual parts; save a PNG; export everything to OBJ.
- **Animation viewer:** plays KeyframeSequence animations on an R6 or R15 block character, with easing styles, looping, speed control, a scrubbable timeline and every keyframe and marker listed.

### Open Cloud

Use Roblox's official [Open Cloud](https://create.roblox.com/docs/cloud) APIs with your own API key:

| Screen | What you can do |
|---|---|
| **Data stores** | List data stores and keys, open, edit, increment and delete entries, browse revisions and restore one, export a whole store to JSON. Also ordered data stores (leaderboards), memory store sorted maps and queues, and flushing the memory store |
| **Servers & Luau** | Publish MessagingService messages to live servers, restart servers (optionally gradually), and run Luau in your place on Roblox's servers, with its output and return values |
| **Bans** | Ban players for a set time or permanently, with alt-account detection and the reason players see; unban; list current bans and the ban log |
| **Assets & places** | Upload models, decals, images, audio, animations and videos; see an asset's details and versions, roll back, archive or restore; download any asset your key can access into the inspector; upload place files as saved or published versions; place version history |
| **API console** | Every operation in Roblox's API reference (over 1,100), organized like the official docs by **feature** (all 37) and by **domain** (all 35). Search, fill in a form (your experience's IDs are filled in for you), send, and copy the request as curl or as a `union_tool.py` command. API-key operations go through your relay; public ones (no sign-in needed) through the public proxies |

Anything that changes or deletes data asks you to confirm first.

About 320 of the operations in Roblox's reference are "legacy" APIs that Roblox accepts only from a signed-in account, using its `.ROBLOSECURITY` cookie. They include all of Trades and Sponsored items, and domains such as privatemessages, notifications and premiumfeatures. The console lists them with their forms and docs and can copy them as curl, but Studlab never sends them: that would mean pasting your account cookie into a web page, which gives full control of your account. Sign-in endpoints on auth.roblox.com are listed for reference only.

#### Setting up Open Cloud (about five minutes)

Browsers block websites from calling Open Cloud directly, so Studlab talks to it through a small relay that **you** run on Cloudflare's free plan. Your key goes only to your relay and then to Roblox.

1. **Deploy the relay.** At [dash.cloudflare.com](https://dash.cloudflare.com), open **Workers & Pages → Create**, start from the Hello World worker and deploy it. Click **Edit code**, replace everything with [`relay/worker.js`](relay/worker.js) (the Connect page has a copy button), and **Deploy**. If you set it up before December 11, 2026, paste the newest version again and deploy: it also reaches badges.roblox.com and catalog.roblox.com.
2. **Create an API key** in the [Creator Dashboard](https://create.roblox.com/dashboard/credentials). Add the APIs you want for your experience, leave **Restrict IP addresses** off (the relay runs on Cloudflare's servers, whose addresses change), and set an expiration date.
3. In Studlab, open **Open Cloud → Connect**, paste the relay address (`https://name.you.workers.dev`) and your key, and test it with your experience.

The key stays in your browser tab unless you tick "Remember on this device". If you'd rather keep it off the browser entirely, add it to the worker as the secret `ROBLOX_API_KEY` together with a password secret `RELAY_TOKEN`, and enter only the password in Studlab. The relay only answers `https://maximum9000.github.io`; to use it from another address, set the worker variable `ALLOWED_ORIGINS` (comma-separated).

### Appearance

34 color themes and 10 designs (Bricks, Flat, Soft, Glass, Pop art, Pixel, Old desktop, Terminal, Notebook, Poster) in any combination. You can also change the accent, font, corners, spacing, page width, navigation (top or side bar), where the summary sits, the background (patterns or your own picture) and falling effects, make your own theme, follow your device's light or dark mode, and share a look as a short theme code. Streamer mode blurs names, IDs and avatars.

### Getting around

Tools live in five areas, each with its own brick color: Look up, Explore, Files, Inspect and Open Cloud. Press `/` (or Ctrl+K) anywhere to look something up or jump to a tool.

## How live data works

Browsers don't let websites read Roblox's APIs directly, so Studlab sends public requests through a community CORS proxy: [RoProxy](https://roproxy.com) first, then RoTunnel if that fails. In **Settings** you can prefer one of them or use your own proxy (an address containing `{sub}`, such as `https://{sub}.myproxy.com`).

Only public data is shown. Some things on Roblox are visible only when signed in, such as server lists, a user's badges, group funds and 3D avatar files. A website can't read those, so Studlab leaves them out.

## The command-line tool: union_tool.py

`union_tool.py` converts unions, bulk-downloads assets, and does everything the Open Cloud screens do, straight from your computer with no relay needed. Downloading assets needs an Open Cloud API key with the `legacy-asset:manage` permission. It needs Python 3.8+; for files with Zstandard chunks, also run `pip install zstandard`.

```
# set your key once (Windows: set ROBLOX_API_KEY=...)
export ROBLOX_API_KEY=your-key

python union_tool.py fetch assets.txt --convert            # downloads to unions/downloaded, converts to unions/converted
python union_tool.py convert "C:\Users\me\Downloads"       # every model file in a folder -> Downloads/converted
python union_tool.py                                       # menu: drag files in, or paste IDs
python union_tool.py convert --help                        # every option
```

Open Cloud commands (`python union_tool.py cloud --help` lists them all):

```
python union_tool.py cloud datastore list 123456                       # data stores of universe 123456
python union_tool.py cloud datastore get 123456 PlayerData Player_1
python union_tool.py cloud datastore set 123456 PlayerData Player_1 '{"coins":50}'
python union_tool.py cloud datastore export 123456 PlayerData -o backup.json
python union_tool.py cloud ordered list 123456 Leaderboard
python union_tool.py cloud memory map-list 123456 Matchmaking
python union_tool.py cloud message 123456 Announcements "Update in 5 minutes"
python union_tool.py cloud restart 123456 --bleed 10
python union_tool.py cloud luau 123456 7891011 script.luau
python union_tool.py cloud ban 123456 156 --duration 7d --reason "Exploiting"
python union_tool.py cloud unban 123456 156
python union_tool.py cloud upload decal.png --type Decal --user 156
python union_tool.py cloud publish 123456 7891011 game.rbxl --publish
python union_tool.py cloud place 1818 --count                          # how many versions a place has
python union_tool.py cloud place 1818 --versions 1-20 -o crossroads    # download versions as .rbxl

python union_tool.py cloud ops datastore entry                         # search operations (--feature, --domain, --all)
python union_tool.py cloud call Cloud_GetUniverse universeId=123456      # call one by ID (API-key and public ones)
```

Commands that change or delete data ask before doing it; add `--yes` to skip the question in scripts. `cloud ops` and `cloud call` download Roblox's API reference once and keep it in `~/.studlab`.

The tool's output is byte-identical to the website's for the same settings.

## Running or hosting it yourself

The whole site is one file, `index.html`, built from `src/`. To change something, edit the files in `src/` and run `python build.py`. `relay/worker.js` is only needed on Cloudflare, for Open Cloud.

## Credits

- RoValra features that need your Roblox sign-in (friend lists and mutual friends, trades, transactions, spending totals, private servers, privacy settings, avatar editing, badge dates) or RoValra's own server (server regions and uptime, update history, bot data, profile effects) are not in Studlab. A website can't do them safely; use RoValra itself for those.
- Many lookups are inspired by features of [RoValra](https://github.com/NotValra/RoValra) by Valra, rebuilt from scratch for the open web. Studlab is not affiliated with RoValra and doesn't use its API.
- Live data comes from Roblox's public web APIs via RoProxy and RoTunnel.
- The asset inspector and the 3D and animation viewers are inspired by the cache viewer of [Fleasion](https://github.com/fleasion/fleasion), rebuilt for files you open yourself. Studlab doesn't intercept, modify or inject anything into the Roblox client.
- The place downloader is based on [Gev's Uncopylocked Place Downloader](https://gevcreates.com/rblxplacedl/).
- The API console and the list of Open Cloud operations are generated from Roblox's API reference in [Roblox/creator-docs](https://github.com/Roblox/creator-docs).
- Roblox mesh formats (versions 1 to 7) and union meshes are read using the formats documented by [rbx_mesh](https://github.com/krakow10/rbx_mesh); model files follow the format documented by [rbx-dom](https://github.com/rojo-rbx/rbx-dom).
- Zstandard decoding uses [fzstd](https://github.com/101arrowz/fzstd) by 101arrowz (MIT).

Studlab is fan-made and is not affiliated with or endorsed by Roblox Corporation. Roblox is a trademark of Roblox Corporation.

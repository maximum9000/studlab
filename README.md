# Studlab

A free toolbench for Roblox. Look up any profile, experience, item or community from a username, ID or link, and convert stored unions back into Studio models. It needs no sign-in, there's nothing to install, and it works in any browser.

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

### Tools

- **Union converter:** turns PartOperationAsset (SolidModel) files back into UnionOperations. It reads the size exactly from the mesh, carries over collision data, can save the source parts, packs many unions into one model, and can convert a whole folder at once. Everything happens in your browser.
- **Bulk download:** paste asset IDs or an asset list and open every union's download. Then convert your Downloads folder in one go.
- **Link toolkit:** pulls every Roblox link, `rbxassetid` and ID out of any text and sorts them by type. You can copy them as IDs, `rbxassetid://` or links, save them as CSV, or send them to Bulk download.

### Themes

**Hub Dark**, **Hub Light**, **Classic 2016**, **Blueprint** and **Null**. Pick one from the menu in the top-right corner or in Settings.

## How live data works

Browsers don't let websites read Roblox's APIs directly, so Studlab sends public requests through a community CORS proxy: [RoProxy](https://roproxy.com) first, then RoTunnel if that fails. In **Settings** you can prefer one of them or use your own proxy (an address containing `{sub}`, such as `https://{sub}.myproxy.com`).

Only public data is shown. Some things on Roblox are visible only when signed in, such as server lists, a user's badges, group funds and 3D avatar files. A website can't read those, so Studlab leaves them out.

## Fully automatic bulk download: union_tool.py

A web page can't download Roblox assets by itself. `union_tool.py` can, using a Roblox Open Cloud API key with the `legacy-asset:manage` scope. It needs Python 3.8+; for files with Zstandard chunks, also run `pip install zstandard`.

```
# set your key once (Windows: set ROBLOX_API_KEY=...)
export ROBLOX_API_KEY=your-key

python union_tool.py fetch assets.txt --convert            # downloads to unions/downloaded, converts to unions/converted
python union_tool.py convert "C:\Users\me\Downloads"       # every model file in a folder -> Downloads/converted
python union_tool.py                                       # menu: drag files in, or paste IDs
python union_tool.py convert --help                        # every option
```

The tool's output is byte-identical to the website's for the same settings.

## Running or hosting it yourself

Studlab is a static site: `index.html`, `css/` and `js/`. It has no build step. Put the folder on any static host (GitHub Pages, Cloudflare Pages, Netlify), or serve it locally with `python -m http.server`. Opening `index.html` directly works for the tools, but live lookups need it served over http(s).

## Credits

- Many lookups are inspired by features of [RoValra](https://github.com/NotValra/RoValra) by Valra, rebuilt from scratch for the open web. Studlab is not affiliated with RoValra and doesn't use its API.
- Live data comes from Roblox's public web APIs via RoProxy and RoTunnel.
- Union meshes are read using the format documented by [rbx_mesh](https://github.com/krakow10/rbx_mesh).
- Zstandard decoding uses [fzstd](https://github.com/101arrowz/fzstd) by 101arrowz (MIT).

Studlab is fan-made and is not affiliated with or endorsed by Roblox Corporation. Roblox is a trademark of Roblox Corporation.

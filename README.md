# Union Converter

Convert Roblox **PartOperationAsset** files (SolidModel assets) back into **UnionOperation** models you can insert in Studio.

Everything runs in your browser: nothing is uploaded and there is nothing to install.

**[Open the converter →](https://maximum9000.github.io/union-converter/)**

## How to use

1. Open the converter and drop in one or more PartOperationAsset files. You can drop them anywhere on the page. Files saved straight from Roblox work as they are, even with no extension, a hash for a name, or gzip compression.
2. Check each file's details. The page shows the class, the MeshData and ChildData sizes, the mesh format and the file's chunk layout, and it flags any problem before you convert.
3. Set the union's properties. They apply to every file. To give a single union its own name, click its name in the list and type a new one.
4. Click **Convert all**, or **Save** on a single file. On the website, one file downloads as `<name>_union.rbxm`; several download together as `unions.zip`.
5. In Studio, right-click **Workspace**, choose **Insert from File…**, and pick the converted `.rbxm`.

## Starting from a list of asset IDs

Open **Start from a list of asset IDs** and paste in plain IDs, or an asset list with lines like:

```
[8418226035|SolidModel|creator|2022-01-01|SolidModel]
```

You can also drop the list's `.txt` file onto the page, or paste it anywhere with Ctrl+V. The page keeps the SolidModel entries (stored unions) and skips deleted and other assets. Each one gets a **Download** link, and a bar tracks how many you've opened. **Copy all links** puts every URL on your clipboard for a download manager.

The links download through your own Roblox login. Roblox requires authentication for asset downloads, so you need to be signed in to roblox.com in the same browser. Assets you don't have access to will fail. Drop the downloaded files into the converter as usual.

## Properties you can set

| Property | Default |
|---|---|
| Name | The name stored in the asset |
| Size / InitialSize | The file's own size if it has one, otherwise 1 × 2.5 × 2.5 |
| Color | 163, 162, 165 (with classic BrickColor presets) |
| Material | SmoothPlastic |
| Transparency | 0 |
| CollisionFidelity | Default |
| RenderFidelity | Precise |
| Anchored, CanCollide, CastShadow | On |
| UsePartColor | Off |

Your settings are remembered in your browser for next time.

## Themes

Pick a theme from the buttons in the top-right corner. The page remembers your choice.

- **Studio:** dark, with a blue accent. This is the default in dark mode.
- **Daylight:** clean and light. This is the default in light mode.
- **Blueprint:** cobalt drafting paper.
- **Null:** near-black with red accents.

## Notes

- **Size:** a UnionOperation scales its mesh by Size ÷ InitialSize. The converter writes the same value to both, so the mesh shows at its stored scale. Resize it in Studio afterwards if you need to.
- **File format:** input must be a binary model. XML models (`.rbxmx`) aren't supported. Re-save them from Studio as binary.
- **Compression:** chunks compressed with LZ4 or Zstandard and uncompressed chunks are all read.
- **Output:** one UnionOperation per file, with an identity CFrame at the origin. MeshData and ChildData are copied byte-for-byte.

## Running it yourself

The whole tool is a single `index.html`. To run it offline, open it in a browser. To host it, put it on any static host: GitHub Pages, Cloudflare Pages, Netlify and so on.

## Credits

Zstandard decoding uses [fzstd](https://github.com/101arrowz/fzstd) by 101arrowz (MIT), bundled inline.

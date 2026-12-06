# Union Converter

Convert Roblox **PartOperationAsset** files (SolidModel assets) back into **UnionOperation** models you can insert in Studio. It comes as a website that runs entirely in your browser, plus a command-line tool for fully automatic bulk downloads.

**[Open the converter →](https://maximum9000.github.io/union-converter/)**

## How to use the website

1. Add PartOperationAsset files with **Add files**, or drop them anywhere on the page. Files saved straight from Roblox work as they are, even with no extension, a hash for a name, or gzip compression. To do a whole folder at once, see **Converting a folder** below.
2. Check each file's details: class, MeshData and its format, ChildData, the chunk layout, and badges for **collision data** and **source parts** when the asset has them.
3. Set the union's properties. They apply to every file. To give a single union its own name, click its name in the list.
4. Choose the **Output**:
   - **Separate files** or **One model**. One model packs every union into a single Model, lined up so none overlap.
   - **Keep collision data**: when the asset carries collision geometry, it's written to the union's PhysicalConfigData, the way Studio stores it.
   - **Also save source parts**: saves each union's original parts (its ChildData) as `NAME_parts.rbxm`.
   - **Compress with LZ4**: smaller files.
5. Click **Convert**, or **Save** on a single file. In Studio, right-click **Workspace**, choose **Insert from File…** and pick the result.

Nothing is uploaded. Everything happens in your browser.

## Converting a folder

Press **Convert a folder** and pick a folder, or drop a folder onto the page. The converter picks out the Roblox model files in it, skips everything else (including results from earlier runs), and lists them ready to convert.

- **Chrome, Edge and Opera:** the converted files are written straight into a new **converted** folder inside the one you picked. The browser asks once for permission to save there.
- **Other browsers:** results download as `FOLDER_converted.zip`, which unzips into a new folder.

Only the folder's top level is read. Subfolders are left alone.

## Bulk download

Paste asset IDs, asset links, or an asset list (lines like `[8418226035|SolidModel|creator|2022-01-01|SolidModel]`) into **Bulk download**. You can also drop the list's `.txt` file onto the page, or paste it anywhere with Ctrl+V. SolidModels are kept; deleted and other assets are skipped.

- **Download all** / **Next 10** open each asset's download in a new tab. The first time, allow pop-ups for the site when your browser asks, then press the button again.
- Each tile also has its own **Download** link, and the page tracks which ones you've opened.
- Roblox requires you to be signed in to download assets, so stay signed in to roblox.com in the same browser. Assets you can't access will fail.
- **Everything in one folder:** the browser saves every download to its Downloads folder. When they finish, press **Convert a folder** and pick Downloads; the converted files go into `Downloads/converted`.

## Fully automatic: union_tool.py

A web page can't fetch Roblox assets by itself. `union_tool.py` can, using a Roblox Open Cloud API key with the `legacy-asset:manage` scope. It downloads every asset in a list and converts them in one go. It needs Python 3.8+; for files with Zstandard chunks, also run `pip install zstandard`.

```
# set your key once (Windows: set ROBLOX_API_KEY=...)
export ROBLOX_API_KEY=your-key

python union_tool.py fetch assets.txt --convert                 # a list file
python union_tool.py fetch "8418226035 8418226089" --convert    # IDs on the command line
python union_tool.py fetch assets.txt --convert --one-model Unions --parts
python union_tool.py convert "C:\Users\me\Downloads"            # every model file in a folder -> Downloads/converted
python union_tool.py convert my_unions -r                       # include subfolders
python union_tool.py convert a.rbxm b.rbxm -o out               # convert local files
python union_tool.py                                            # menu: drag files in, or paste IDs
python union_tool.py convert --help                             # every option
```

`fetch` puts everything in one folder: downloads in `OUTPUT/downloaded/` and conversions in `OUTPUT/converted/`. `OUTPUT` is `unions` unless you set `-o`. `convert` writes to a new `converted` folder next to its input. The tool's output is byte-identical to the website's for the same settings.

## Properties you can set

| Property | Default |
|---|---|
| Name | The name stored in the asset |
| Size / InitialSize | The real size: stored in the file, or measured from the mesh |
| Color | 163, 162, 165 (with classic BrickColor presets) |
| Material | SmoothPlastic |
| Transparency | 0 |
| CollisionFidelity | Default |
| RenderFidelity | Precise |
| Anchored, CanCollide, CastShadow | On |
| UsePartColor | Off |

The website remembers your settings in your browser.

## Themes

Pick a theme from the menu in the top-right corner: **Hub Dark**, **Hub Light**, **Blueprint** or **Null**.

## Notes

- **Size:** PartOperationAssets downloaded from Roblox don't store a size. The converter decodes the union's mesh and measures it, so each union gets its exact real size. If the mesh can't be read, it falls back to the bounding box of the source parts, then to 1 × 2.5 × 2.5. Size and InitialSize get the same value, so the mesh shows at its true scale.
- **Names:** these assets all carry Roblox's default name "Instance", so the unions are named "Union". Files downloaded from Roblox have a random hash for a name, so results are named like `Union 05923dcd_union.rbxm`, keeping the first 8 characters of the original file name so you can tell which is which.
- **File format:** input must be a binary model. XML models (`.rbxmx`) aren't supported.
- **Validation:** output was checked with [rbx-dom](https://github.com/rojo-rbx/rbx-dom)'s `rbx_binary` reader.
- **History:** this project started from a trimmed-down `converter.py`. Its unused helpers showed what the fuller original did, and those features were rebuilt here: multi-union models, CustomPhysicalProperties, PhysicalConfigData and LZ4 output.

## Credits

Zstandard decoding on the website uses [fzstd](https://github.com/101arrowz/fzstd) by 101arrowz (MIT), bundled inline.

union-converter is a fan-made tool. It is not affiliated with or endorsed by Roblox Corporation.

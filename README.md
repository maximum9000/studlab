# Union Converter

Convert Roblox **PartOperationAsset** `.rbxm` files back into **UnionOperation** models you can insert in Studio.

Everything runs in your browser: nothing is uploaded and there is nothing to install.

**[Open the converter →](https://gomezalbertopablo1974-lab.github.io/union-converter/)**

## How to use

1. Open the converter and drop in one or more PartOperationAsset `.rbxm` files.
2. Check each file's details. The page shows the class, the MeshData and ChildData sizes, and the file's chunk layout, and it flags any problem before you convert.
3. Set the union's properties. They apply to every file.
4. Click **Convert and download**. One file downloads as `<name>_union.rbxm`; several download together as `unions.zip`.
5. In Studio, right-click **Workspace**, choose **Insert from File…**, and pick the converted `.rbxm`.

## Properties you can set

| Property | Default |
|---|---|
| Name | The name stored in the asset |
| Size / InitialSize | The file's own size if it has one, otherwise 1 × 2.5 × 2.5 |
| Color | 163, 162, 165 |
| Material | SmoothPlastic |
| Transparency | 0 |
| CollisionFidelity | Default |
| RenderFidelity | Precise |
| Anchored, CanCollide, CastShadow | On |
| UsePartColor | Off |

Your settings are remembered in your browser for next time.

## Notes

- **Size:** a UnionOperation scales its mesh by Size ÷ InitialSize. The converter writes the same value to both, so the mesh shows at its stored scale. Resize it in Studio afterwards if you need to.
- **File format:** input must be a binary `.rbxm`. XML models (`.rbxmx`) aren't supported. Re-save them from Studio as binary.
- **Compression:** chunks compressed with LZ4 or Zstandard and uncompressed chunks are all read.
- **Output:** one UnionOperation with an identity CFrame at the origin. MeshData and ChildData are copied byte-for-byte.

## Running it yourself

The whole tool is a single `index.html`. To run it offline, open it in a browser. To host it, put it on any static host: GitHub Pages, Cloudflare Pages, Netlify and so on.

## Credits

Zstandard decoding uses [fzstd](https://github.com/101arrowz/fzstd) by 101arrowz (MIT), bundled inline.

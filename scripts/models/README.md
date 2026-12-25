# How the furniture is made

`public/models/kit/*.glb` is generated. Never edit those files by hand: change the recipe and rebuild.

```bash
npm run models -- stove blue_bin
```

Without names it rebuilds everything (about half an hour). It needs Node, `curl`, and a Python with Blender inside:

```bash
pip install bpy fonttools brotli
```

| Step | File | What it does |
|---|---|---|
| 1 | `prepare.mjs` | downloads surface photos (wood, fabric, tiles) and sign fonts into `.cache/` |
| 2 | `scans.mjs`, `scan.mjs` | real scanned furniture and the project's own older models → metres, floor at 0, front to +Z, few triangles. The list `SCANS` says where each comes from; `raw: true` means "a part for a recipe", not a finished thing |
| 3 | `blender/*.py` | one function per thing (`home`, `food`, `town`, `office`, `critters`); `kit.py` holds the shared modelling and baking helpers, `art.py` paints the pictures |
| 4 | `post.mjs` | packs the result: small vertices, WebP textures |

Also here: `people/` makes the townsfolk ([its own README](people/README.md)), `trees.cjs` grows the two street trees with ez-tree, and `icons.cjs` (`npm run icons`, needs the dev
server on 5173) photographs every asset for the catalog and everyone's face for the phone.

**Rules for a recipe**: real metres, origin on the floor in the middle, front towards +Z. Anything that opens or turns
is its own named node with its origin on the hinge; `movingParts` in the Asset Editor refers to that name. In the asset,
tick **keep its own size** (`meshFit.realSize`): the footprint then only says how much floor the thing takes.

Where everything comes from, and under which licence: [CREDITS.md](../../CREDITS.md).

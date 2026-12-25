# Credits

The short version is in the game: title screen → Options → Credits (`thanks` in `data/title.json`).

## 3D models (`public/models/kit`)

Everything there is rebuilt by `scripts/models` (see its README). Things not listed below were modelled for this game.

### Amazon Berkeley Objects — CC BY 4.0

[Dataset](https://amazon-berkeley-objects.s3.amazonaws.com/index.html), [licence](https://creativecommons.org/licenses/by/4.0/).
Credit for the data, including all images and 3D models: Amazon.com. Credit for building the dataset, archives and
benchmark sets: Matthieu Guillaumin, Thomas Dideriksen, Kenan Deng, Himanshu Arora (Amazon.com), Jasmine Collins and
Jitendra Malik (UC Berkeley). **Changes**: resized to metres, simplified, textures reduced; some were split into
moving parts, repainted, or combined with parts of our own.

armchair, armchair_leather, bar_cart, beanbag, bed, bed_metal, corkboard, deer_head, desk, dresser, futon, gaming_chair,
heater, kitchen_cart, mirror, nightstand, pineapple_neon, portable_ac, recliner, rug, sofa, sofa_leather, stool,
study_desk, tripod_lamp, tv_stand, wall_clock, wall_lamp, wardrobe; parts of bench_press, stereo and weight_rack. The exact product number of each is in `scripts/models/scans.mjs`.

### Google Scanned Objects — CC BY-SA 4.0

By Google Research ([paper](https://arxiv.org/abs/2204.11918)), [licence](https://creativecommons.org/licenses/by-sa/4.0/).
**Changes**: resized, simplified, textures reduced and repainted, combined with parts of our own. **Our modified
versions are shared under the same licence.**

coffee_machine, toaster, raccoon (it also posed for poster_raccoon), and the plates, bowls, mugs and laptops in meal, snack,
coffee, dirty_dishes, desk, boxes, picnic_table, hotdog_cart and the counters.

### Poly Haven — CC0

[polyhaven.com](https://polyhaven.com), as packed by the npm package `fitout-assets`. Plants, cafe table and stacking chair:
Rico Cilliers, James Ray Cock, Ulan Cabanilla, Ethan Place. Picture frames and side table: James Ray Cock. Surfaces
(wood, brick, fabric, stone, tiles): colormass, Rico Cilliers, Rob Tuytel, Dimitrios Savva, Charlotte Baglioni, Amal Kumar,
Jenelle van Heerden, Sergej Majboroda.

### Trees

Grown with [ez-tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck (MIT); leaves drawn for this game.

## People (`public/models/people`)

Built by `scripts/models/people`. Bodies, faces, clothes, shoes and hair come from [MakeHuman](http://www.makehumancommunity.org)
and its community asset packs, all released as **CC0**: MakeHuman team (Data Collection AB, Joel Palmius, Jonas Hauquier),
Margaret Toigo, Elvaerwyn, culturalibre, RehmanPolanski, aethelraed, mindfront, wdg; read from the npm package `ara3d-data` by
Joshua Olatunde. **Changes**: reshaped, repainted, refitted to this game's skeleton, simplified. Hats, scarves, vests, name tags
and prints were made for this game. Nobody here is a real person.

## Lettering

Anton, Bebas Neue, Caveat, Great Vibes, Kaushan Script, Lobster, Oswald, Pacifico, Permanent Marker, Playfair Display,
Press Start 2P, Roboto Condensed, VT323, Yellowtail, through [Fontsource](https://fontsource.org) (SIL Open Font
Licence; Permanent Marker is Apache 2.0).

## Tools

three.js (MIT), Blender (used through Python to model and bake), glTF Transform and meshoptimizer (MIT).

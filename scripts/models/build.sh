#!/bin/bash
# npm run models [-- id …] — rebuilds public/models/kit. See README.md next to this file.
# JOBS = Blender processes side by side (default 3), PYTHON = a Python that has `bpy` and `fonttools`.
set -e
cd "$(dirname "$0")/../.."
here=scripts/models; cache=${CONDO_CACHE:-$PWD/$here/.cache}; py=${PYTHON:-python3}; jobs=${JOBS:-3}
export CONDO_CACHE=$cache CONDO_TEX=$cache/tex CONDO_FONTS=$cache/fonts CONDO_RAW=$cache/raw CONDO_TMP=$cache/tmp CONDO_OUT=$cache/baked CONDO_THREADS=${THREADS:-2}
[ -d $here/node_modules ] || (cd $here && npm install --silent)
mkdir -p "$CONDO_TMP" "$CONDO_OUT"
[ -d "$CONDO_FONTS" ] || PYTHON=$py node $here/prepare.mjs
CONDO_OUT=public/models/kit node $here/scans.mjs "$@"            # scanned furniture (and raw parts for the recipes)
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($("$py" $here/blender/build.py --list | grep '^NAME ' | cut -d' ' -f2))
for ((j = 0; j < jobs; j++)); do
  part=(); for ((i = j; i < ${#names[@]}; i += jobs)); do part+=("${names[i]}"); done
  [ ${#part[@]} -eq 0 ] || "$py" $here/blender/build.py "${part[@]}" &
done; wait
files=(); for name in "${names[@]}"; do [ ! -f "$CONDO_OUT/$name.glb" ] || files+=("$CONDO_OUT/$name.glb"); done
[ ${#files[@]} -eq 0 ] || node $here/post.mjs "${files[@]}" --out=public/models/kit

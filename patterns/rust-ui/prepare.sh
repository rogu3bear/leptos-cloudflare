#!/usr/bin/env bash
# Create a local preview from tracked starter inputs. Never edit the source app.
set -euo pipefail

if [[ $# != 2 || ( $1 != demo && $1 != control ) ]]; then
    echo "Usage: bash patterns/rust-ui/prepare.sh {demo|control} NEW_DIRECTORY" >&2
    exit 2
fi
mode=$1
pattern="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
source_root="$(cd "$pattern/../.." && pwd -P)"
base="$(git -C "$source_root" rev-parse --verify HEAD)"
parent="$(cd "$(dirname "$2")" && pwd -P)"
dest="$parent/$(basename "$2")"
case "$dest" in
    "$source_root"|"$source_root"/*) echo "Choose a directory outside the starter." >&2; exit 2 ;;
esac

# Refuse existing paths, including empty directories and symlinks.
mkdir -m 700 "$dest"
git -C "$source_root" archive "$base" | tar -x -C "$dest"
cd "$dest"
git init -q
mkdir -p var
printf '%s %s\n' "$base" "$mode" > var/rust-ui-source
if [[ "$mode" == demo ]]; then
    git apply --check "$pattern/demo.patch"
    for path in src/components/rust_ui scripts/browser/rust-ui.spec.cjs rust-ui.css; do
        if [[ -e "$path" || -L "$path" ]]; then
            echo "Example would overwrite $path. Inspect the new copy." >&2
            exit 1
        fi
    done
    git apply "$pattern/demo.patch"
    cp -R "$pattern/rust_ui" src/components/rust_ui
    cp "$pattern/LICENSE" src/components/rust_ui/LICENSE
    cp "$pattern/demo.css" rust-ui.css
    cp "$pattern/rust-ui.spec.cjs" scripts/browser/rust-ui.spec.cjs
fi
printf 'Prepared %s from %s in %s\n' "$mode" "$base" "$dest"

#!/usr/bin/env bash
# Download an official Omeka S release, verify it and unpack it.
#
#     test/php/fetch-omeka.sh 4.3.0 /scratch/omeka-4.3.0
#
# DIR must not exist yet. Prints the release's root, which is what the scripts
# beside this one take as OMEKA_PATH.
#
# omeka-releases.json is the list of releases this theme is tested on, each
# with the SHA-256 of its release ZIP; a version that is not in it is refused.
set -euo pipefail

version="${1:?usage: fetch-omeka.sh VERSION DIR}"
dir="${2:?usage: fetch-omeka.sh VERSION DIR}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

sha256="$(php -r 'echo json_decode(file_get_contents($argv[1]), true)[$argv[2]] ?? "";' "$here/omeka-releases.json" "$version")"
if [ -z "$sha256" ]; then
    echo "Omeka S $version is not in test/php/omeka-releases.json." >&2
    exit 2
fi
if [ -e "$dir" ]; then
    echo "$dir already exists." >&2
    exit 2
fi

mkdir -p "$dir"
curl -fsSL "https://github.com/omeka/omeka-s/releases/download/v$version/omeka-s-$version.zip" -o "$dir/omeka.zip"
echo "$sha256  $dir/omeka.zip" | sha256sum --check --strict >&2
unzip -q "$dir/omeka.zip" -d "$dir"
rm "$dir/omeka.zip"

root="$(find "$dir" -maxdepth 2 -name bootstrap.php -printf '%h\n' -quit)"
test -n "$root"
echo "$root"

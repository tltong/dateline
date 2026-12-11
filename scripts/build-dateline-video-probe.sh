#!/usr/bin/env bash
# Build the production MP4 probe from a checksummed upstream FFmpeg release.
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
version=8.1.4
# Verified against the upstream release signature (key FCF986EA15E6E293A5644F10B4322F04D67658D8).
sha256=8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
archive="ffmpeg-$version.tar.xz"
cd "$work"
curl -fsS --retry 2 --max-time 120 "https://ffmpeg.org/releases/$archive" -o "$archive"
printf '%s  %s\n' "$sha256" "$archive" | sha256sum --check --strict
tar -xf "$archive"
cd "ffmpeg-$version"
./configure --disable-everything --disable-autodetect --disable-network --disable-doc \
  --disable-x86asm --disable-ffmpeg --disable-ffplay --enable-ffprobe \
  --enable-demuxer=mov --enable-protocol=file --enable-parser=h264,aac \
  --enable-decoder=h264,aac --extra-ldflags=-static
make -j "${DATELINE_PROBE_BUILD_JOBS:-4}" ffprobe
strip ffprobe
./ffprobe -version > version.txt
grep -Eq "^ffprobe version ${version//./[.]}( |$)" version.txt
install -m 0755 ffprobe "$root/app/functions/utils/video/ffprobe"

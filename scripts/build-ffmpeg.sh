#!/bin/bash
# Builds a small, self-contained ffmpeg from pinned sources: build-ffmpeg.sh <output file>
#
# Ready-made macOS builds are either large or compiled with --enable-nonfree,
# which may not be redistributed. This one is GPL only. Commits are fetched by
# hash, so git itself verifies the sources.
set -euo pipefail

FFMPEG=74e4393595cf2b5857f0da925c4e0dd74ea306e5 # n9.1
X264=31e19f92f00c7003fa115047ce50978bc98c3a0d   # stable

out="$(mkdir -p "$(dirname "$1")" && cd "$(dirname "$1")" && pwd)/$(basename "$1")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
jobs="$(getconf _NPROCESSORS_ONLN)"

get() { # folder url commit
  git init -q "$work/$1"
  git -C "$work/$1" fetch -q --depth 1 "$2" "$3"
  git -C "$work/$1" checkout -q FETCH_HEAD
}
get x264 https://github.com/mirror/x264 "$X264"
get ffmpeg https://github.com/FFmpeg/FFmpeg "$FFMPEG"

native=(--enable-openssl)
if [ "$(uname)" = Darwin ]; then
  export MACOSX_DEPLOYMENT_TARGET=13.0
  native=(--enable-securetransport --enable-videotoolbox --enable-audiotoolbox)
fi

cd "$work/x264"
./configure --prefix="$work/lib" --enable-static --enable-pic --disable-cli --disable-opencl --bit-depth=8 --chroma-format=420 >/dev/null
make -s -j"$jobs" install

cd "$work/ffmpeg"
PKG_CONFIG_PATH="$work/lib/lib/pkgconfig" ./configure \
  --enable-gpl --enable-version3 --enable-libx264 \
  --disable-autodetect --enable-zlib "${native[@]}" \
  --disable-doc --disable-debug --disable-ffplay --disable-ffprobe --disable-devices \
  --pkg-config-flags=--static --extra-cflags="-I$work/lib/include" --extra-ldflags="-L$work/lib/lib" ||
  { tail -20 ffbuild/config.log; exit 1; }
make -s -j"$jobs" ffmpeg
strip ffmpeg
cp ffmpeg "$out"
"$out" -hide_banner -version | head -2

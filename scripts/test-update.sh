#!/bin/bash
# Checks the in-app update on a real Mac: test-update.sh <RemakeVideo.app> <release zip>
# A local feed announces the zip as version 99.0.0; the running app has to
# download it, verify it, replace itself and start again.
set -euo pipefail
work="$(mktemp -d)"
app="$work/Apps/RemakeVideo.app"
mkdir -p "$work/Apps" "$work/www"
ditto "$1" "$app"
cp "$2" "$work/www/RemakeVideo-99.0.0-$(uname -m | sed s/x86_64/x64/).zip"
name="$(basename "$work"/www/*.zip)"
sum="$(shasum -a 256 "$work/www/$name" | cut -d' ' -f1)"
port=18765
cat > "$work/www/latest.json" <<JSON
{"tag_name":"v99.0.0","html_url":"http://127.0.0.1","assets":[{"name":"$name","browser_download_url":"http://127.0.0.1:$port/$name","digest":"sha256:$sum"}]}
JSON
node -e '
  const [dir, port] = process.argv.slice(1), fs = require("fs"), file = (url) => dir + "/" + require("path").basename(url)
  require("http").createServer((q, r) => fs.stat(file(q.url), (e, s) => {
    if (e) return r.writeHead(404).end()
    r.writeHead(200, { "content-length": s.size })
    fs.createReadStream(file(q.url)).pipe(r)
  })).listen(Number(port), "127.0.0.1")
' "$work/www" $port &
server=$!
trap 'kill $server 2>/dev/null || true; pkill -f "$app/Contents/MacOS" || true' EXIT
curl -fsS --noproxy '*' --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "http://127.0.0.1:$port/latest.json"

before="$(stat -f %i "$app/Contents/MacOS/RemakeVideo")"
REMAKEVIDEO_DATA="$work/data" REMAKEVIDEO_FEED="http://127.0.0.1:$port/latest.json" REMAKEVIDEO_SMOKE=update "$app/Contents/MacOS/RemakeVideo"

for _ in $(seq 120); do
  after="$(stat -f %i "$app/Contents/MacOS/RemakeVideo" 2>/dev/null || echo none)"
  if [ "$after" != none ] && [ "$after" != "$before" ] && pgrep -f "$app/Contents/MacOS/RemakeVideo" >/dev/null; then
    codesign --verify --deep --strict "$app"
    echo "Güncelleme çalışıyor: uygulama değişti ve yeniden açıldı."
    exit 0
  fi
  sleep 1
done
echo "Güncelleme tamamlanmadı." >&2
ls -laR "$work/Apps" | head -20 >&2
exit 1

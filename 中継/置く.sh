#!/bin/zsh
# トラベラーの中継を Cloudflare に置く(1回だけ。直した時も同じでよい)。FLOWER の中継/置く.sh と同じ形
# 前にいること:
#   - ~/.config/flower/keys.env に CLOUDFLARE_API_TOKEN(期限内)と GEMINI_API_KEY(FLOWER と同じ鍵・無料枠のまま)
#   - ~/.config/trip-map/keys.env に TRIP_ALLOWED_EMAILS=家族のGoogleアカウント(カンマ区切り)
# wrangler は FLOWER の中継のものを使う(こちらに node_modules を置かない)
set -e
cd "${0:A:h}"
K=~/.config/flower/keys.env
TK=~/.config/trip-map/keys.env
W=~/Developer/FLOWER/中継/node_modules/.bin/wrangler
T=$(grep '^CLOUDFLARE_API_TOKEN=' $K 2>/dev/null | cut -d= -f2-)
[ -n "$T" ] && export CLOUDFLARE_API_TOKEN="$T"
$W whoami | grep -q "logged in" || { echo "※ Cloudflare の鍵が使えない(期限切れなら作り直して keys.env へ)"; exit 1; }
grep -q '^TRIP_ALLOWED_EMAILS=.' $TK || { echo "※ $TK に TRIP_ALLOWED_EMAILS がない"; exit 1; }
if grep -q "置く.sh が書きかえる" wrangler.toml; then
  ID=$($W kv namespace create TRIP_COUNTS 2>&1 | grep -oE '[0-9a-f]{32}' | head -1)
  [ -n "$ID" ] || { echo "※ KV がつくれなかった"; exit 1; }
  sed -i '' "s/^id = .*/id = \"$ID\"/" wrangler.toml
fi
grep '^GEMINI_API_KEY=' $K | cut -d= -f2- | $W secret put GEMINI_API_KEY
grep '^TRIP_ALLOWED_EMAILS=' $TK | cut -d= -f2- | $W secret put ALLOWED_EMAILS
# iPhone アプリの合い言葉(アプリの中は Google のログインが通らないため)。無ければここでつくる。画面には出さない
grep -q '^TRIP_APP_KEY=.' $TK || echo "TRIP_APP_KEY=$(openssl rand -hex 32)" >> $TK
grep '^TRIP_APP_KEY=' $TK | cut -d= -f2- | $W secret put APP_KEY
grep '^TRIP_APP_KEY=' $TK | cut -d= -f2- > ../ios/Traveler/relay.key   # アプリに入れる(git には入れない。.gitignore)
chmod 600 ../ios/Traveler/relay.key
URL=$($W deploy 2>&1 | tee /dev/stderr | grep -oE 'https://[a-z0-9.-]+\.workers\.dev' | head -1)
[ -n "$URL" ] || { echo "※ 住所が分からなかった"; exit 1; }
sed -i '' "s|^const TT_RELAY = '[^']*';|const TT_RELAY = '$URL/timetable';|" ../index.html
echo "置いた: $URL  (index.html の TT_RELAY に書いた。BUILD を変えて push すると iPhone に届く)"

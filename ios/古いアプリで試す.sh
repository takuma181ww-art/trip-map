#!/bin/zsh
# 公開の前に、家族の端末に入っている古いアプリで、ページが白くならずに出るかを試す
# (2026-12-05 Taku「古いアプリの iPhone Air で開くと何も出ない」。新しいページを出す前に、古いアプリで開いて確かめる決まりにした)
#
# 使い方: ios/古いアプリで試す.sh [ページのフォルダ]   (省略するとこのリポジトリ)
# - 古いアプリ = ios/配った版.txt の1行目のコミット。シミュレーター用に1回だけ組み立てて ~/Library/Caches/trip-map-oldapp/ に置く
# - ページを Mac の中で配り(localhost)、古いアプリをシミュレーターで開いて、日常の画面にカードが出るかを見る
# - 通れば 0、出なければ 1。画面の写真は ~/Library/Caches/trip-map-oldapp/最後の試し.png
set -u
REPO=${0:A:h:h}
PAGE=${1:-$REPO}
OLD=$(head -1 "$REPO/ios/配った版.txt")
SIM=${TRAV_SIM:-331E1CB9-3B6F-4616-BD1F-81DDB10AD876}
PORT=${TRAV_PORT:-8819}
BASE=~/Library/Caches/trip-map-oldapp
CACHE=$BASE/$OLD
APP=$CACHE/dd/Build/Products/Debug-iphonesimulator/Traveler.app
BID=com.takuvlog.Traveler.ios

say() { print -- "[古いアプリで試す] $*" }

if [[ ! -d $APP ]]; then
  say "古いアプリ($OLD)を組み立てます(初回だけ・数分)"
  mkdir -p $CACHE/src
  git -C $REPO archive $OLD ios | tar -x -C $CACHE/src || { say "古い版を取り出せません"; exit 1; }
  xcodebuild -project $CACHE/src/ios/Traveler.xcodeproj -scheme Traveler \
    -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath $CACHE/dd -quiet build >$CACHE/build.log 2>&1 \
    || { say "組み立てに失敗(記録 $CACHE/build.log)"; exit 1; }
fi

xcrun simctl boot $SIM 2>/dev/null
xcrun simctl bootstatus $SIM -b >/dev/null 2>&1
xcrun simctl install $SIM $APP || { say "シミュレーターに入れられません"; exit 1; }
# 試しの予定がないと「出たかどうか」が分からないので、カレンダーの許可を先に出しておく
xcrun simctl privacy $SIM grant calendar $BID 2>/dev/null

python3 -m http.server $PORT --bind 127.0.0.1 --directory $PAGE >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1

xcrun simctl launch --terminate-running-process $SIM $BID -debugBase http://localhost:$PORT/ -debugNoGeo 1 -debugSeed 1 >/dev/null
DATA=$(xcrun simctl get_app_container $SIM $BID data)
OUT=$DATA/tmp/debug.out
JS='(() => { const c = document.querySelector("#cards"); return JSON.stringify({ build: typeof BUILD === "string" ? BUILD : null, cards: c ? c.children.length : -1, err: !!document.querySelector("#error") }); })()'

result=""
for i in {1..20}; do
  sleep 2
  rm -f $OUT
  print -r -- "$JS" > $DATA/tmp/debug.js
  sleep 2
  [[ -f $OUT ]] && result=$(cat $OUT)
  if [[ $result == *'"cards":'[1-9]* && $result != *'"err":true'* ]]; then break; fi
done
xcrun simctl io $SIM screenshot $BASE/最後の試し.png >/dev/null 2>&1

if [[ $result == *'"cards":'[1-9]* && $result != *'"err":true'* ]]; then
  say "OK 古いアプリ($OLD)でカードが出ました $result"
  exit 0
fi
say "だめ 古いアプリ($OLD)で画面が出ません $result(写真 $BASE/最後の試し.png)"
exit 1

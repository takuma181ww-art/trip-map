#!/bin/zsh
# 「予定を入れる」の時刻の当て方を Mac の上で試す(iOS アプリと同じ EventParser.swift・TimeGuess.swift を使う)
cd "${0:A:h}/../.." || exit 1
out="${TMPDIR:-/tmp}/traveler_timeguess_test"
xcrun swiftc -o "$out" ios/Traveler/EventParser.swift ios/Traveler/TimeGuess.swift _しくみ/時刻の当て方の試し/main.swift 2>&1 | grep -v warning: || true
[ -x "$out" ] || { echo "組み立てに失敗"; exit 1; }
"$out"

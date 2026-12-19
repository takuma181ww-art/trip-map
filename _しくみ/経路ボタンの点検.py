#!/usr/bin/env python3
"""経路ボタンの点検(2026-12-18 Takuさん「経路をボンと押せば目的地になるのが売り。いつの間にか消えていた」)

予定のカードの下のボタンに、現在地からの Google マップの経路(maps/dir)が必ず入っているかを見る。
座標がない予定・旅行の画面でも出す形(dirUrl を btns に使う)が崩れたら止める。
コミット前の点検(.git/hooks/pre-commit)から動く。手で動かす時: python3 _しくみ/経路ボタンの点検.py
"""
import re
import sys
from pathlib import Path

html = (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")
ng = []

if not re.search(r"function dirUrl\(it, mode\)[\s\S]{0,300}maps/dir/\?api=1", html):
    ng.append("dirUrl(現在地からの経路のリンク)がない")
else:
    body = re.search(r"function dirUrl\(it, mode\) \{([\s\S]*?)\n\}", html)
    if not body or "googleQuery" not in body.group(1):
        ng.append("dirUrl が座標のない予定(場所の文字だけ)に対応していない")

blk = re.search(r"\} else if \(hasPlace \|\| it\.googleQuery\) \{([\s\S]*?)\n  \}", html)
if not blk:
    ng.append("カードの下のボタン(日本の予定)の所が見つからない")
else:
    for mode in ("driving", "transit"):
        if f"dirUrl(it, '{mode}')" not in blk.group(1):
            ng.append(f"カードの下に {mode} の経路ボタンがない")
    if re.search(r"if \(!?DAILY", blk.group(1)) or "isPlace(" in blk.group(1):
        ng.append("経路ボタンが日常の画面・座標ありの時だけに絞られている")

# 直しが iPhone のアプリに届くか(2026-12-18 Takuさん「iPhone の画面が全然変わってない」)。
# アプリは開きっぱなしのページを使い回すので、戻った時と3分おきに新しい版を確かめる形が崩れたら止める
if not re.search(r"window\.travShown = [^\n]*buildCheckOnReturn\(\)", html):
    ng.append("アプリに戻った時(travShown)に新しい版を確かめていない")
if "window.travBuildCheck = buildCheckOnReturn" not in html:
    ng.append("アプリから呼ぶ travBuildCheck がない")
swift = Path(__file__).resolve().parent.parent / "ios/Traveler/WebScreen.swift"
if swift.exists():
    s = swift.read_text(encoding="utf-8")
    if not re.search(r"func pageShown\(\) \{[\s\S]{0,200}buildCheck\(\)", s):
        ng.append("アプリ(WebScreen.swift)が戻った時に版の確かめを呼んでいない")
    if "checkNewBuild" not in s:
        ng.append("アプリが古いページ(checkNewBuild だけ)の版の確かめに対応していない")

# 2026-12-18 Takuさん「明日(12/19 松本)の画面に経路ボタンが出ない」
# 1) 日を変えた先(別の住所)でも新しい版を読む: 読み直しを止める印は「いまの住所の ?v=」で見る(画面全体で1つ覚える形に戻さない)
m = re.search(r"async function checkNewBuild\(\) \{([\s\S]*?)\n\}", html)
if not m or "q.get('v') === b" not in m.group(1) or re.search(r"'build-reload'\) === b", m.group(1)):
    ng.append("版の読み直しが住所ごとになっていない(日を変えた先で古い版が残る)")
if not re.search(r"const dailyHref = [^\n]*BUILD", html):
    ng.append("日を変える時の住所(dailyHref)に版の印が付いていない")
# 2) どのカードでも、今いる所からの経路ボタンを行き先を聞く箱・「出る時刻」「前の予定から」より上に出す
#    (2026-12-18 夜 Takuさん「2枚目以降に今いる所から行くボタンがない」。カードは高さが決まっていて中でスクロールするので、
#     下に置くと2枚目以降では見えない。前の点検はボタンが「ある」かしか見ず、置き場所を見落とした)
if not re.search(r"\$\{btns \? `<div class=\"btns\">\$\{btns\}</div>` : ''[\s\S]{0,400}\$\{askPlaceHtml\(it, i\)\}\s*\$\{leaveHtml\(it, i\)\}", html):
    ng.append("今いる所からの経路ボタンが、行き先の箱・「出る時刻」「前の予定から」より上に1つだけ出る形になっていない")
if "🚇 前の予定から</a>" not in html or "🚗 前の予定から</a>" not in html:
    ng.append("2枚目以降の「前の予定から」(🚇・🚗)が消えている(今いる所からと両方並べる)")
# 3) 設計の決まり(12/18 Takuさん): 距離の警告は知らせるだけ。ボタンを出す・出さないの条件に遠さ(farKm)を使わない
card = re.search(r"\nfunction cardHtml\(it, i\) \{([\s\S]*?)\n\}\n", html)
if not card:
    ng.append("cardHtml が見つからない")
else:
    c = card.group(1)
    if "farKm" in c or re.search(r"\bfar\b", c):
        ng.append("カードのボタンの条件に遠さ(farKm)が入っている(距離の警告は知らせるだけ)")
    # ボタンの列を出す所は1つだけで、btns があれば必ず出る(条件を足さない)
    if len(re.findall(r"\$\{btns \? `<div class=\"btns\">\$\{btns\}</div>` : ''", c)) != 1 or re.search(r"\$\{btns &&", c):
        ng.append("カードのボタンの列が、場所があっても出ない条件になっている")
    # 置き場所: 「出る時刻・前の予定から」(leaveHtml)より前。「行けた」(visitHtml)は 12/19 からカードの頭(card-head の中・小さい1行)に置く
    # ので、頭にあるならよい。下に置くならボタンより後(見えなくなるのを防ぐ。見えるかは カードの試し が描いて見る)
    pb, pl, pv = c.find("<div class=\"btns\">${btns}"), c.find("${leaveHtml(it, i)}"), c.find("${visitHtml(it, i)}")
    h0 = c.find("<div class=\"card-head\">"); ph = h0, c.find("<div class=\"name\">", h0 + 1)
    in_head = ph[0] >= 0 and ph[0] < pv < ph[1]
    if min(pb, pl, pv) < 0 or not (pb < pl) or not (in_head or pl < pv):
        ng.append("今いる所からのボタンが「前の予定から」「行けた」より下にある(2枚目以降で見えなくなる)")
for css in re.findall(r"\.place-line\.far[^{]*\{[^}]*\}|\.card\.far[^{]*\{[^}]*\}", html):
    if ".btns" in css or "pointer-events" in css:
        ng.append("遠すぎる警告の見た目がボタンを隠す・押せなくしている")

if ng:
    print("経路ボタンの点検: だめ(見たのは index.html。ボタンが消えたなら戻す・わざと形を変えたならこの点検の正規表現も直す)")
    for x in ng:
        print("  - " + x)
    sys.exit(1)
print("経路ボタンの点検: OK")

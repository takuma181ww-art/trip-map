#!/usr/bin/env python3
"""機能の点検(2026-12-18 Takuさん「勝手に消えちゃうミスが今後金輪際起きないように」)

前にあった機能・ボタン・画面などが、直しのついでに消えていないかをコミットの前に見る。
一覧はリポジトリの頭の `機能の一覧.json`。中の「機能」1つずつについて、
「場所」のファイル(どれか1つ)に「あるはず」の文字が全部あるかを見る(文字の一致。正規表現ではない)。

- コミットに入る中身(git の index = add した中身)で見る。`--作業` を付けると作業中のファイルで見る。
- 一覧から機能を外したのに「消してよいと言われた」に名前・日付・Takuさんの言葉が無ければ止める
  (消す時は Takuさんに聞く決まり)。
- 一覧の「ほかの点検」に書いたコマンドも動かす(例: トラベラーの経路ボタンの点検)。
- 1つでもだめなら終了コード 1 = コミットしない。

手で動かす: python3 <このファイル> [--作業]
自分の試し: python3 <このファイル> --自己テスト
同じ中身のものが全アプリにある(元: ~/Developer/外出先/_しくみ/機能の点検/機能の点検.py)。直す時は全部そろえる。
"""
import json
import os
import shlex
import subprocess
import sys
import tempfile

一覧の名前 = "機能の一覧.json"


def git(*args, cwd=None):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True)


def 頭(cwd=None):
    r = git("rev-parse", "--show-toplevel", cwd=cwd)
    if r.returncode != 0:
        print("機能の点検: Git の中ではありません")
        sys.exit(1)
    return r.stdout.decode().strip()


def 読む(top, path, 作業):
    """コミットに入る中身を読む。無ければ None"""
    if 作業:
        p = os.path.join(top, path)
        if not os.path.isfile(p):
            return None
        with open(p, "rb") as f:
            return f.read().decode("utf-8", "replace")
    r = git("show", ":" + path, cwd=top)
    if r.returncode != 0:
        return None
    return r.stdout.decode("utf-8", "replace")


def HEADの一覧(top):
    r = git("show", "HEAD:" + 一覧の名前, cwd=top)
    if r.returncode != 0:
        return None
    try:
        return json.loads(r.stdout.decode("utf-8"))
    except ValueError:
        return None


def 点検(top, 作業=False):
    ng = []
    文 = 読む(top, 一覧の名前, 作業)
    前 = HEADの一覧(top)
    if 文 is None:
        if 前 is not None:
            return ["機能の一覧.json が消えている(一覧ごと消すのは Takuさんに聞く)"], 0
        print("機能の点検: 機能の一覧.json がない枝なので見ません")
        return [], 0
    try:
        一覧 = json.loads(文)
    except ValueError as e:
        return ["機能の一覧.json が JSON として読めない: %s" % e], 0

    機能 = 一覧.get("機能") or []
    if not 機能:
        ng.append("機能の一覧.json の「機能」が空")
    cache = {}
    for k in 機能:
        名 = k.get("名前", "(名前なし)")
        場所 = k.get("場所") or []
        if isinstance(場所, str):
            場所 = [場所]
        あるはず = k.get("あるはず") or []
        if isinstance(あるはず, str):
            あるはず = [あるはず]
        if not 場所 or not あるはず:
            ng.append("「%s」: 場所かあるはずが空" % 名)
            continue
        中身 = []
        for p in 場所:
            if p not in cache:
                cache[p] = 読む(top, p, 作業)
            if cache[p] is not None:
                中身.append(cache[p])
        if not 中身:
            ng.append("「%s」: ファイル %s が無い" % (名, "・".join(場所)))
            continue
        for s in あるはず:
            if not any(s in c for c in 中身):
                ng.append("「%s」: %s に「%s」が無い" % (名, "・".join(場所), s))

    # 一覧から外した機能は、Takuさんの OK の記録が要る
    if 前 is not None:
        今の名 = {k.get("名前") for k in 機能}
        ok = {}
        for d in 一覧.get("消してよいと言われた") or []:
            if d.get("名前") and d.get("日付") and d.get("Takuさんの言葉"):
                ok[d["名前"]] = d
        for k in 前.get("機能") or []:
            n = k.get("名前")
            if n and n not in 今の名 and n not in ok:
                ng.append("「%s」を一覧から外した。消すなら Takuさんに聞き、「消してよいと言われた」に名前・日付・Takuさんの言葉を書く" % n)

    # ほかの点検
    for cmd in 一覧.get("ほかの点検") or []:
        r = subprocess.run(cmd if isinstance(cmd, list) else shlex.split(cmd), cwd=top)
        if r.returncode != 0:
            ng.append("ほかの点検が落ちた: %s" % (cmd if isinstance(cmd, str) else " ".join(cmd)))
    return ng, len(機能)


def 自己テスト():
    """仮の Git を作って、消えたら止まる・残っていれば通る・外したら止まる を確かめる"""
    me = os.path.abspath(__file__)
    d = tempfile.mkdtemp(prefix="機能の点検_試し_")
    def run(*a):
        return subprocess.run(list(a), cwd=d, capture_output=True)
    run("git", "init", "-q")
    run("git", "config", "user.email", "kinou-tenken")
    run("git", "config", "user.name", "t")
    with open(os.path.join(d, "a.html"), "w") as f:
        f.write("<button>🚗 経路</button>\n<button>🚇 電車</button>\n")
    一覧 = {"機能": [{"名前": "経路", "場所": ["a.html"], "あるはず": ["🚗 経路"]},
                     {"名前": "電車", "場所": ["a.html"], "あるはず": ["🚇 電車"]}]}
    with open(os.path.join(d, 一覧の名前), "w") as f:
        json.dump(一覧, f, ensure_ascii=False)
    run("git", "add", "-A")
    run("git", "commit", "-qm", "初め")
    結果 = []
    ng, _ = 点検(d)
    結果.append(("残っていれば通る", ng == []))
    with open(os.path.join(d, "a.html"), "w") as f:
        f.write("<button>🚇 電車</button>\n")
    run("git", "add", "-A")
    ng, _ = 点検(d)
    結果.append(("ボタンが消えたら止まる", len(ng) == 1 and "経路" in ng[0]))
    ng, _ = 点検(d, 作業=True)
    結果.append(("作業中のファイルでも止まる", len(ng) == 1))
    一覧["機能"] = 一覧["機能"][1:]
    with open(os.path.join(d, 一覧の名前), "w") as f:
        json.dump(一覧, f, ensure_ascii=False)
    run("git", "add", "-A")
    ng, _ = 点検(d)
    結果.append(("一覧から黙って外したら止まる", len(ng) == 1 and "Takuさんに聞き" in ng[0]))
    一覧["消してよいと言われた"] = [{"名前": "経路", "日付": "2026-12-18", "Takuさんの言葉": "試し"}]
    with open(os.path.join(d, 一覧の名前), "w") as f:
        json.dump(一覧, f, ensure_ascii=False)
    run("git", "add", "-A")
    ng, _ = 点検(d)
    結果.append(("OK の記録があれば通る", ng == []))
    os.remove(os.path.join(d, 一覧の名前))
    run("git", "add", "-A")
    ng, _ = 点検(d)
    結果.append(("一覧ごと消したら止まる", len(ng) == 1))
    subprocess.run(["mv", d, os.path.expanduser("~/.Trash/")], capture_output=True)
    よい = all(x for _, x in 結果)
    for n, x in 結果:
        print(("OK  " if x else "だめ ") + n)
    print("自己テスト: " + ("全部 OK" if よい else "だめ"))
    return 0 if よい else 1


def main():
    if "--自己テスト" in sys.argv:
        sys.exit(自己テスト())
    top = 頭()
    ng, n = 点検(top, 作業="--作業" in sys.argv)
    if ng:
        print("✖ 機能の点検: 前にあった機能が消えています。コミットを止めました")
        for x in ng:
            print("  - " + x)
        print("  決まり: 直しのついでに機能を消さない。消す時は Takuさんに聞く(CLAUDE.md の「機能を消さない」)")
        print("  わざと変えた時は、機能の一覧.json の「あるはず」を新しい形に直す(機能が残っている時だけ)")
        sys.exit(1)
    if n:
        print("機能の点検: OK(%d 個の機能が残っている)" % n)


if __name__ == "__main__":
    main()

# EARTH TERRARIUM WORLD

一つの地球を「地球・冒険・図鑑」の3つの視点から楽しむゲーム。既存の3つの成果を統合する新しいプロジェクトです。

**現在：Phase 2(地球・図鑑・ゲームのデータの接続)の途中。** 確認用：https://tetetepoke.github.io/earth-terrarium-world/

| 読む順 | 文書 | 内容 |
|---|---|---|
| 1 | [DEVELOPMENT_STATUS](docs/DEVELOPMENT_STATUS.md) | いまの状態と作業報告 |
| 2 | [DEVELOPMENT_MASTER_PLAN](docs/DEVELOPMENT_MASTER_PLAN.md) | 全体計画、決まったこと、各 Phase の完了条件と見積もり |
| 3 | [ARCHITECTURE](docs/ARCHITECTURE.md) | 既存コードの使い方と統合の構造 |
| 4 | [SHARED_DATA_SPEC](docs/SHARED_DATA_SPEC.md) | 座標・地球・図鑑・セーブの共通データ |
| 5 | [UI_DESIGN](docs/UI_DESIGN.md) | 3つのメニューと画面の整理 |
| 6 | [PERFORMANCE_PLAN](docs/PERFORMANCE_PLAN.md) | iPhone 向けの予算と読み込み方 |

## 守ること

- 既存リポジトリ・公開ページ・セーブデータ・科学計算エンジンを壊さない、消さない。
- 科学計算をゲームの都合で変えない。
- 取得できないデータは推測で補わず「未取得」と記録する。

## 動かし方

```
git clone --recurse-submodules https://github.com/tetetepoke/earth-terrarium-world
npm ci
npm run dev      # 開発
npm test         # テスト
npm run build    # dist/ に書き出し
```

`vendor/earth-terrarium` は既存リポジトリの参照(版を固定)。ここでは変更しない。

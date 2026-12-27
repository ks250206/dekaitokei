# ORBIT — でかい時計

**[時計を開く](https://ks250206.github.io/dekaitokei/)**

宇宙から見た日本を背景に、日本標準時（JST）を立体の数字で24時間表示するデジタル時計です。背景は東京の実際の太陽に合わせて、夜・朝焼け・昼・夕焼けと移り変わります。

![ORBIT の表示例](preview.webp)

## iPadで使う

Safariで上のリンクを開き、右上の全画面ボタンをタップします。全画面表示に対応していない場合は、Safariの共有メニューから「ホーム画面に追加」を選び、追加したアイコンから開いてください。

- 歯車から秒を非表示にすると、時・分をさらに大きく表示できます。
- 「背景と数字の動き」で、雲の流れ、星のまたたき、数字の回転などをまとめて切り替えられます。オフにすると表示が変わるときだけ描画するため、電池も節約できます。
- 「空の一日を早回しで見る」を押すと、24時間分の空の変化を48秒で確認できます。その間も時計の数字は正しい時刻のままです。
- 自動ロック防止も設定できます。自動ロック防止には対応ブラウザが必要で、省電力モードなどでは使えない場合があります。
- 右上の同期状態をタップすると、最終同期時刻や端末との時刻差を確認し、手動で再同期できます。

## 空と立体表示

[three.js](https://threejs.org/)（WebGL 2）で描画しています。WebGL 2を使えない環境では、同じ配色の平面表示に自動で切り替わります。

- 日付と時刻から東京の太陽高度を計算し、空・大気・雲・海・街明かり・数字の色を決めます。日の出と日の入りの時刻は季節に応じて変わります。
- 月は、東京から見た実際の高さと方位、満ち欠けに従って動きます。東（画面右）の地平線から昇り、西（左）に沈みます。昼に出ている月は青空に淡く見え、沈んでいる間は現れません。
- 星は、昼も上空の暗い部分に見えます。
- 太陽の画面上の位置は、数字に重ならないように演出したものです。月は空全体を画面に収まるように縮めて配置し、数字の後ろを通るときは暗くします。
- 数字と文字の背後は、空の明るさに応じてわずかに暗くし、どの時間帯でも読めるようにしています。

`?sky=06:50` や `?sky=2026-06-21T19:00` をURLに付けると、背景だけを指定した日本時間に固定できます。

## 時刻の合わせ方

ブラウザから[情報通信研究機構（NICT）の日本標準時](https://www.nict.go.jp/JST/JST5.html)の時刻サーバーへHTTPSで問い合わせます。サーバーの送信時刻と通信の往復時間から端末の時計との差を推定し、表示を補正します。端末自体の時計は変更しません。

表示中は15分ごとに再同期します。通信の遅延やブラウザの描画タイミングによって誤差が生じます。同期できないときは「端末時刻」と表示し、端末の時計を日本時間（UTC+9）に換算して表示しながら2分ごとに再試行します。

## 開発と公開

`python3 -m http.server 8765 --directory site` を実行して [localhost:8765](http://localhost:8765/) を開きます。main ブランチに push すると GitHub Actions が site ディレクトリを GitHub Pages に公開します。ビルドは不要です。

## 素材

- 地表、夜景、雲：NASA EOSDIS [GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) の Blue Marble Next Generation、Black Marble、VIIRS Corrected Reflectance（Suomi NPP、2022年11月9日と2023年11月3日）
- 標高：[Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)（[出典の一覧](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)）
- 月：[Solar System Scope](https://www.solarsystemscope.com/textures/)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）

いずれもカメラから見た形への投影と色調補正を行いました。three.js は [MIT ライセンス](site/vendor/three.LICENSE)です。コードのライセンスは [MIT](LICENSE) です。

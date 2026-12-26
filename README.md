# ORBIT — でかい時計

**[時計を開く](https://ks250206.github.io/dekaitokei/)**

宇宙から見た日本の夜景を背景に、日本標準時（JST）を24時間制で表示するデジタル時計です。

![ORBIT の表示例](preview.webp)

## iPadで使う

Safariで上のリンクを開き、右上の全画面ボタンをタップします。全画面表示に対応していない場合は、Safariの共有メニューから「ホーム画面に追加」を選び、追加したアイコンから開いてください。

- 歯車から秒を非表示にすると、時・分をさらに大きく表示できます。
- 星の動きと自動ロック防止も設定できます。自動ロック防止には対応ブラウザが必要で、省電力モードなどでは使えない場合があります。
- 右上の同期状態をタップすると、最終同期時刻や端末との時刻差を確認し、手動で再同期できます。

## 時刻の合わせ方

ブラウザから[情報通信研究機構（NICT）の日本標準時](https://www.nict.go.jp/JST/JST5.html)の時刻サーバーへHTTPSで問い合わせます。サーバーの送信時刻と通信の往復時間から端末の時計との差を推定し、表示を補正します。端末自体の時計は変更しません。

表示中は15分ごとに再同期します。通信の遅延やブラウザの描画タイミングによって誤差が生じます。同期できないときは「端末時刻」と表示し、端末の時計を日本時間（UTC+9）に換算して表示しながら2分ごとに再試行します。

## 開発と公開

`python3 -m http.server 8765 --directory site` を実行して [localhost:8765](http://localhost:8765/) を開きます。main ブランチに push すると GitHub Actions が site ディレクトリを GitHub Pages に公開します。

## 素材

地球の夜景と雲は [Solar System Scope](https://www.solarsystemscope.com/textures/) の Earth Night Map と Earth Clouds（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）を使用。球面投影、色調補正、大気光と星空の合成を行いました。コードのライセンスは [MIT](LICENSE) です。

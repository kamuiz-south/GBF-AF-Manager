# GBF AF Manager & Collector

グラブルアーティファクト（AF）の管理効率を向上させるためのツールセットです。
本ツールは「Manager（判定用）」と「Collector（収集用拡張機能）」の2つで構成されています。

> [!CAUTION]
> **本ツールは「バイブコーディング（AI対話による超速開発）」によって作成されたアプリケーションです。**
> 利用にあたっては、以下の内容をよく読み、すべて自己責任でご使用ください。

---

## 🚀 公開URL・配布ファイル

用途に合わせてブラウザ版、またはアプリ版を選択してください。

### 1. Webブラウザ版 (AF Manager)
[https://kamuiz-south.github.io/GBF-AF-Manager/](https://kamuiz-south.github.io/GBF-AF-Manager/)
- **特徴**: インストール不要で即座に使用可能。
- **注意**: 拡張機能との「送信」を連動させるには、ゲームとManagerを同一ブラウザで開く必要があります。

### 2. デスクトップアプリ版 (AF Manager)
[GitHub Releases](https://github.com/kamuiz-south/GBF-AF-Manager/releases) から最新の `.zip` をダウンロードしてください。
- **ファイル名**: `GBF_AF_Manager_installer_x.x.x.zip` または `GBF_AF_Manager_portable_x.x.x.zip`
- **特徴**: PC上で独立して動作。**ゲームとManagerでブラウザを分けたい場合に最適です。**
- **更新方法**: インストール版はサイドバー下部のバージョン表示からアプリ内更新を確認できます。ポータブル版はGitHubの最新ZIPをダウンロードして差し替えてください。

### 3. AF Collector (ブラウザ拡張機能)
[GitHub Releases](https://github.com/kamuiz-south/GBF-AF-Manager/releases) から `AF_Collector_x.x.x.zip` をダウンロードしてください。
- **役割**: ゲーム内画面からデータを収集し、Managerへ転送します。

### 🎁 おすすめプリセット
すぐに設定を試したい方向けのサンプルです。[presets/](./presets/) フォルダ内の JSON を Manager の設定タブからインポートして使用してください。
- `valuation_formula.json`: 評価計算式の設定（スキルごとの乗算係数など）
- `criteria.json`: 確保AF条件の設定（どのスキルを持つAFを残すか）
※内容はあまり練られていません。ご自身の環境に合わせて調整して使用することを推奨します。

---

## 📖 使い方（クイックスタート）

[![使い方の簡単な説明](https://img.youtube.com/vi/Qe8Dmeex4VQ/maxresdefault.jpg)](https://youtu.be/Qe8Dmeex4VQ?si=jaLnFebmiSgNtc-v)

※v1.0.1の動画です。拡張機能の収集機能はアップデートによりF5や一時放置に対応しました。

1. **拡張機能の導入**: 解凍した拡張機能をブラウザに「展開して読み込み」で追加します。
2. **データの収集**: 
   - ゲーム内のAF一覧ページを開き、拡張機能のポップアップから**「収集開始」**をクリックします。
   - **全ページ（すべてのAFが表示されるまで）ページをめくって表示させます。**
   - 完了後、ポップアップから**「送信」または「DL」**をクリックしてManagerへ渡します。
3. **判定の実行**: Managerにデータが取り込まれたら、「確保AF条件」タブで希望のスキルを設定します。
4. **計算**: 「確保フラグ計算」や、設定タブの「廃棄ボタン」を押すことで、条件に沿ったマークが自動で付与されます。

---

## 🛡️ 安全性と仕組みについて

### AF Collector (ブラウザ拡張機能)
- **非干渉の設計**: 表示情報の読み取りに特化しており、**データの改ざん、自動操作、通信の偽装などは一切行いません。**
- **開発者モード対応**: 安全性を重視する方向けに、F12の開発者モード経由での手動取込もサポートしています。

### AF Manager (ブラウザ版 / アプリ版)
- **独立プロセス**: Managerはいずれの形態でもゲーム本体とは完全に別の場所で動作し、ゲームの挙動に一切干渉しません。

---

## 🗑️ アンインストール・データの削除

### 1. Webブラウザ版
- ブラウザの設定から「サイトデータ（Cookieと他のサイトデータ）」を削除してください。これによりIndexedDB内のAFデータが消去されます。

### 2. デスクトップアプリ版 (インストーラー / ポータブル)
- **アプリ本体**: インストーラー版はWindowsの「アプリと機能」からアンインストールしてください。ポータブル版は `.exe` ファイルを削除するだけです。
- **ローカルデータ**: アプリを削除しても設定やAFデータはPCに残ります。完全に削除したい場合は、以下のフォルダをまるごと削除してください。
  - `%LOCALAPPDATA%\jp.af-manager.app\`

### 3. AF Collector (拡張機能)
- ブラウザの拡張機能管理画面（`chrome://extensions/`）から「削除」を選択してください。

---

## 🔨 ソースからビルドする

自分でビルドしたい方向けの手順です。

### 前提条件

| ツール | 用途 |
|---|---|
| [Node.js](https://nodejs.org/) (v18+) | フロントエンド（React + Vite）のビルド |
| [Rust](https://www.rust-lang.org/tools/install) (stable) | Tauriバックエンドのコンパイル |
| [Tauri CLI](https://v2.tauri.app/start/prerequisites/) | デスクトップアプリのビルド・パッケージング |

> [!NOTE]
> Windows環境では、Rustのインストール時に [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) も必要になります。Tauri公式の[前提条件ガイド](https://v2.tauri.app/start/prerequisites/)を参照してください。

### ビルド手順

```bash
# 1. リポジトリをクローン
git clone https://github.com/kamuiz-south/GBF-AF-Manager.git
cd GBF-AF-Manager

# 2. フロントエンドの依存関係をインストール
cd af-manager
npm install

# 3. デスクトップアプリをビルド（フロントエンド + Tauri）
npx tauri build
```

ビルド成果物は `af-manager/src-tauri/target/release/` に出力されます。

### リリースパッケージの作成

プロジェクトルートの `build.bat` を実行すると、以下の一連の処理が自動で行われます。

1. フロントエンドビルド + Tauriアプリのコンパイル
2. インストーラー（MSI / NSIS）のZIPアーカイブ作成
3. ポータブル版（単体.exe）のZIPアーカイブ作成
4. AF Collector（ブラウザ拡張機能）のZIPアーカイブ作成

出力先: `releases/` フォルダ

> [!NOTE]
> `build.bat` は手動配布用のZIPを作成します。自動更新用の署名済みリリースは、次の「自動更新のリリース」のGitHub Actions手順を使用してください。

### 自動更新のリリース（メンテナー向け）

インストール版の自動更新は、Tauri Updater の署名付きリリースを使って配信します。
ポータブル版は自動更新の対象外で、GitHub の ZIP を差し替えて更新します。

#### 1. 署名キーを作成する（初回のみ）

秘密鍵はリポジトリの外に保存し、**絶対にコミットしないでください**。

```powershell
cd af-manager
npm.cmd run tauri -- signer generate -w "$env:USERPROFILE\.tauri\gbf-af-manager.key"
```

> [!NOTE]
> PowerShell の実行ポリシーで `npm.ps1` がブロックされる環境では、`npm` の代わりに `npm.cmd` を使用してください。

生成された公開鍵ファイル（`gbf-af-manager.key.pub`）の内容全体（Base64 文字列）を控えます。
`RW...` で始まる行だけでは Tauri Updater が公開鍵を読み込めないため、必ずファイル全体を使用してください。
秘密鍵は指定したファイルに保存されます。パスワードを設定した場合は、そのパスワードも安全な場所に保管してください。

#### 2. GitHub に公開鍵と秘密鍵を登録する

リポジトリの **Settings → Secrets and variables → Actions** で以下を登録します。

| 種類 | 名前 | 内容 |
|---|---|---|
| Variables | `TAURI_UPDATER_PUBLIC_KEY` | 公開鍵ファイル `.key.pub` の内容全体（Base64） |
| Secrets | `TAURI_SIGNING_PRIVATE_KEY` | 秘密鍵ファイルの内容 |
| Secrets | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | 秘密鍵のパスワード（設定した場合のみ） |

公開鍵は配布物に埋め込まれるため秘密情報ではありません。秘密鍵は GitHub Secrets とオフラインのバックアップだけに保管してください。
`tauri.conf.json` の `plugins.updater.pubkey` には公開鍵を設定します。`TAURI_UPDATER_PUBLIC_KEY` は、ビルド時に Updater を有効化するための値としても使用されます。

> [!NOTE]
> 更新ファイルは Tauri Updater の署名で検証されます。Windows のコード署名（有料の証明書）は使用しないため、初回インストール時に SmartScreen の警告が表示される場合があります。

#### 3. タグを push してリリースする

1. `af-manager/package.json` の `version` を更新する
2. コミットして `v1.1.4` のようなタグを作成し、push する
3. GitHub Actions の `Build and publish desktop release` が以下を実行する
   - バージョンとタグの一致確認
   - 署名付きインストーラーと `latest.json` の生成
   - ポータブル ZIP、インストーラー ZIP、AF Collector ZIP の生成
   - ドラフトリリースへのアップロード
4. ドラフトリリースの内容を確認して **Publish release** する

> [!IMPORTANT]
> 自動更新の確認先は `releases/latest/download/latest.json` です。
> ドラフトのままでは配信されないため、必ずリリースを公開してください。

> [!NOTE]
> 自動更新に対応していない旧バージョン（v1.1.3以前）からは、最初の1回だけ手動でインストーラーを実行してください。
> 一度自動更新対応版をインストールすれば、以降はアプリ内から更新できます。

ローカルで署名付きビルドを確認する場合:

```powershell
cd af-manager
$env:TAURI_UPDATER_PUBLIC_KEY = "<公開鍵>"
$env:TAURI_SIGNING_PRIVATE_KEY = "$env:USERPROFILE\.tauri\gbf-af-manager.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<パスワード>"
npm.cmd run tauri -- build --config src-tauri/tauri.release.conf.json
```

通常の `npx tauri build` では署名鍵や更新用ファイルは不要ですが、そのビルドでは自動更新は有効になりません。

---

## ⚖️ 免責事項・ライセンス

- **自己責任**: 本ツールを利用したことで発生したいかなる不利益についても、開発者は一切の責任を負いません。
- **License**: 本プロジェクトは [MIT License](./LICENSE) の下で公開されています。商用・非商用を問わず、自由に利用、改変、再配布が可能です。
- **Credits**:
  - UI Icons by Lucide Contributors (ISC License)
  - 武器アイコン: v1.1.2以前は [game-icons.net](https://game-icons.net/)（Lorc / Delapouite / John Colburn、CC BY 3.0）、v1.1.3以降はオリジナル手描き。
- **Cygames社の権利について**: 本プロジェクトには、株式会社Cygames様の権利に帰属する画像・音声等のゲーム内アセットは一切含まれていません。本ツールは非公式のユーザー制作ツールであり、公式の運営とは一切関係ありません。

---
Developed with the power of Vibe Coding.

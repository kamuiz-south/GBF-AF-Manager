fn main() {
  // 公開鍵を差し替えたときに option_env! の値を再評価させる。
  println!("cargo:rerun-if-env-changed=TAURI_UPDATER_PUBLIC_KEY");
  tauri_build::build()
}

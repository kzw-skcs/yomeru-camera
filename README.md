# よめるカメラ
ゲーム画面などの漢字を写すと、ひらがなで大きく表示して読み上げるPWA。文字認識・ふりがな変換は端末内で実行（APIなし）。
- 語の補正・読みの追加: `worker.js` の `FIX` と `YOMI`（変更したら `sw.js` の `APP` の番号を上げる）
- `vercel.json` のヘッダーは高速化（マルチスレッド）に必要
- 使用部品: PP-OCRv6 (PaddleOCR / Apache-2.0), ONNX Runtime Web (MIT), kuromoji.js (Apache-2.0), IPADIC

import { mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const out = "public/study-ocr";
mkdirSync(out, { recursive: true });
for (const file of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "tesseract.js/dist/tesseract.min.js",
  "tesseract.js/dist/tesseract.min.js.LICENSE.txt",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
]) {
  copyFileSync(join(process.argv[2] || "node_modules", file), join(out, file.split("/").pop()));
}

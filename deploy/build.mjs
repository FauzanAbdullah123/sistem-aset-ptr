/* Build frontend untuk deploy (Vercel & Netlify).
   Membundle client/ yang sama dengan versi Muse, tetapi:
   - @hatch/space-sdk/client diganti shim lokal (API -> serverless function
     di /api, sesi cookie HttpOnly),
   - macro actionFields diganti atribut form manual yang setara,
   - tidak ada environment variable / kunci apa pun yang disuntikkan ke
     bundle client (service_role key hanya ada di serverless function). */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";

const deployDir = dirname(fileURLToPath(import.meta.url));
const rootDir = join(deployDir, "..");
const clientDir = join(rootDir, "client");
const outDir = join(deployDir, "dist");
const assetsDir = join(outDir, "assets");

await rm(outDir, { force: true, recursive: true });
await mkdir(assetsDir, { recursive: true });

const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 8);

/* --- CSS: Tailwind v4 lewat PostCSS --- */
let cssSource = await readFile(join(clientDir, "src", "theme.css"), "utf8");
/* Resolusi paket dari deploy/node_modules (di Vercel/Netlify tidak ada
   node_modules di root), dan arahkan pemindaian kelas ke client/src. */
cssSource = cssSource
  .replace(
    '@import "tailwindcss";',
    `@import "${join(deployDir, "node_modules", "tailwindcss", "index.css")}";`,
  )
  .replace(
    '@import "tailwindcss-safe-area";',
    `@import "${join(deployDir, "node_modules", "tailwindcss-safe-area", "index.css")}";`,
  );
cssSource += '\n@source "../../client/src";\n';

const cssResult = await postcss([tailwindcss()]).process(cssSource, {
  from: join(clientDir, "src", "theme.css"),
  to: join(assetsDir, "app.css"),
});
const cssName = `app-${hash(cssResult.css)}.css`;
await writeFile(join(assetsDir, cssName), cssResult.css);

/* --- JS: esbuild --- */
const deployShims = {
  name: "deploy-shims",
  setup(build) {
    build.onResolve({ filter: /^@hatch\/space-sdk\/client$/ }, () => ({
      path: join(deployDir, "shims", "space-sdk-client.ts"),
    }));
    /* CSS sudah diproses terpisah di atas. */
    build.onResolve({ filter: /\.css$/ }, () => ({ path: "css", namespace: "empty" }));
    build.onLoad({ filter: /.*/, namespace: "empty" }, () => ({
      contents: "export default {};",
      loader: "js",
    }));
    /* App.tsx: ganti macro actionFields dengan shim fields lokal. */
    build.onLoad({ filter: /client\/src\/App\.tsx$/ }, async (args) => {
      let contents = await readFile(args.path, "utf8");
      contents = contents
        .replace(
          'import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };',
          'import { FIELDS } from "../../deploy/shims/fields";',
        )
        .replace("const FIELDS = actionFields<typeof Actions>();", "");
      if (contents.includes("@hatch/space-sdk/fields")) {
        throw new Error("Import macro actionFields belum terganti di App.tsx");
      }
      return { contents, loader: "tsx", resolveDir: dirname(args.path) };
    });
  },
};

/* splitting: ExcelJS + recharts jadi chunk terpisah yang dimuat lazy
   (latency, Zan 11 Des 2026) — bundle awal turun dari ±2MB. Nama
   file ber-hash bawaan esbuild untuk cache jangka panjang. */
const jsResult = await esbuild.build({
  entryPoints: [join(clientDir, "src", "main.tsx")],
  bundle: true,
  splitting: true,
  minify: true,
  format: "esm",
  target: ["es2022"],
  jsx: "automatic",
  outdir: assetsDir,
  entryNames: "app-[hash]",
  chunkNames: "chunk-[hash]",
  /* Paket dicari di deploy/node_modules, bukan root. */
  nodePaths: [join(deployDir, "node_modules")],
  loader: { ".jpg": "file", ".jpeg": "file", ".png": "file", ".webp": "file" },
  assetNames: "[name]-[hash]",
  publicPath: "/assets/",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [deployShims],
  metafile: true,
  logLevel: "info",
});

/* Entry JS = output yang punya entryPoint di metafile. */
const jsOutput = Object.entries(jsResult.metafile.outputs).find(([, o]) => o.entryPoint)?.[0];
if (!jsOutput) throw new Error("Output JS tidak ditemukan");
const jsName = jsOutput.split("/").pop();

/* --- Favicon: logo PTR sebagai ikon tab browser ---
   Logo (client/src/assets/logo-ptr.png, 230x230, TRANSPARAN) disalin
   langsung sebagai favicon — tanpa konversi, supaya transparansinya
   tetap terjaga (konversi RGB seperti dulu akan mengembalikan background
   putih). Tab browser umumnya terang, jadi pintu biru-putih tetap terbaca.
   PENTING — nama file favicon-v2.png (bukan favicon.png). Favicon lama
   (dari logo-ptr.jpg, latar putih, URL /favicon.png) sempat ter-cache di
   browser/HP Zan; URL yang sama tidak akan di-fetch ulang, jadi file live
   yang sudah transparan pun tetap tampil putih di HP-nya. Nama baru
   memaksa browser mengambil ulang file transparan. /favicon.png tetap
   disalin juga (transparan) untuk browser yang meminta jalur konvensional. */
async function buatFavicon() {
  const logo = join(clientDir, "src", "assets", "logo-ptr.png");
  await copyFile(logo, join(outDir, "favicon.png"));
  await copyFile(logo, join(outDir, "favicon-v2.png"));
  return { nama: "favicon-v2.png", mime: "image/png" };
}

/* --- index.html --- */
const favicon = await buatFavicon();
const html = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
    <meta name="color-scheme" content="light dark" />
    <meta name="description" content="Sistem Manajemen GA — PT Pintu Tiga Raharja" />
    <link rel="icon" type="${favicon.mime}" href="/${favicon.nama}" />
    <link rel="apple-touch-icon" href="/${favicon.nama}" />
    <title>Sistem Manajemen GA | PT Pintu Tiga Raharja</title>
    <link rel="stylesheet" href="/assets/${cssName}" />
    <script type="module" src="/assets/${jsName}"></script>
  </head>
  <body>
    <div data-generated-space-root=""></div>
  </body>
</html>
`;
await writeFile(join(outDir, "index.html"), html);
console.log(`Build deploy selesai: dist/index.html, assets/${jsName}, assets/${cssName}`);

/* Build frontend untuk Netlify.
   Membundle client/ yang sama dengan versi Muse, tetapi:
   - @hatch/space-sdk/client diganti shim lokal (API -> Netlify Function,
     sesi cookie HttpOnly),
   - macro actionFields diganti atribut form manual yang setara,
   - tidak ada environment variable / kunci apa pun yang disuntikkan ke
     bundle client (service_role key hanya ada di Netlify Function). */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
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
/* Resolusi paket dari deploy/node_modules (di Netlify tidak ada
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
const netlifyShims = {
  name: "netlify-shims",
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

const jsResult = await esbuild.build({
  entryPoints: [join(clientDir, "src", "main.tsx")],
  bundle: true,
  minify: true,
  format: "esm",
  target: ["es2022"],
  jsx: "automatic",
  outfile: join(assetsDir, "app.js"),
  /* Paket dicari di deploy/node_modules, bukan root. */
  nodePaths: [join(deployDir, "node_modules")],
  loader: { ".jpg": "file", ".jpeg": "file", ".png": "file", ".webp": "file" },
  assetNames: "[name]-[hash]",
  publicPath: "/assets/",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [netlifyShims],
  metafile: true,
  logLevel: "info",
});

/* Nama file JS ber-hash untuk cache jangka panjang. */
const jsOutput = Object.keys(jsResult.metafile.outputs).find((p) => p.endsWith("app.js"));
if (!jsOutput) throw new Error("Output JS tidak ditemukan");
const jsText = await readFile(jsOutput, "utf8");
const jsName = `app-${hash(jsText)}.js`;
await writeFile(join(assetsDir, jsName), jsText);
await rm(jsOutput);

/* --- Favicon: logo PTR sebagai ikon tab browser ---
   Logo (client/src/assets/logo-ptr.jpg, 230x230) dikonversi ke PNG —
   favicon JPEG tidak andal di Safari. Dicoba Python PIL lalu ImageMagick;
   kalau tidak ada konverter di environment build (mis. Netlify), fallback
   salin JPG apa adanya sebagai /favicon.jpg. Mengembalikan nama file +
   MIME-nya untuk dipakai di template HTML. */
function jalankan(cmd, args) {
  return new Promise((selesai) => {
    execFile(cmd, args, { timeout: 20000 }, (err) => selesai(!err));
  });
}
async function buatFavicon() {
  const logo = join(clientDir, "src", "assets", "logo-ptr.jpg");
  const png = join(outDir, "favicon.png");
  const jpg = join(outDir, "favicon.jpg");
  const okPIL = await jalankan("python3", [
    "-c",
    "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2])",
    logo,
    png,
  ]);
  if (okPIL) return { nama: "favicon.png", mime: "image/png" };
  const okMagick =
    (await jalankan("convert", [logo, png])) ||
    (await jalankan("magick", [logo, png]));
  if (okMagick) return { nama: "favicon.png", mime: "image/png" };
  await copyFile(logo, jpg);
  return { nama: "favicon.jpg", mime: "image/jpeg" };
}

/* --- index.html --- */
const favicon = await buatFavicon();
const html = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="light dark" />
    <meta name="description" content="Sistem Aset PT Pintu Tiga Raharja" />
    <link rel="icon" type="${favicon.mime}" href="/${favicon.nama}" />
    <link rel="apple-touch-icon" href="/${favicon.nama}" />
    <title>Sistem Aset PT Pintu Tiga Raharja</title>
    <link rel="stylesheet" href="/assets/${cssName}" />
    <script type="module" src="/assets/${jsName}"></script>
  </head>
  <body>
    <div data-generated-space-root=""></div>
  </body>
</html>
`;
await writeFile(join(outDir, "index.html"), html);
console.log(`Build Netlify selesai: dist/index.html, assets/${jsName}, assets/${cssName}`);

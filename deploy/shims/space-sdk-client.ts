/* Pengganti @hatch/space-sdk/client untuk build deploy (Vercel & Netlify).
   Di Muse, aksi server dijalankan runtime Muse; di deploy, aksi yang sama
   dijalankan serverless function di /api — di Vercel itu file
   deploy/api/index.js, di Netlify di-proxy netlify.toml dari /api ke
   /.netlify/functions/api (jadi satu URL client berlaku di kedua platform).
   Sesi login memakai cookie HttpOnly yang diterbitkan function,
   jadi token asli tidak pernah disimpan di localStorage / terbaca JS. */
import { QueryClient } from "@tanstack/react-query";

export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    /* staleTime 30 detik: pindah menu/remount tidak refetch sia-sia;
       mutasi tetap invalidate + refetch seperti sebelumnya. */
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
    mutations: { retry: false },
  },
});

export async function fileToBase64(
  file: Blob,
): Promise<{ dataBase64: string; mimeType: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { dataBase64: btoa(binary), mimeType: file.type || "application/octet-stream" };
}

type ActionFn = (args?: Record<string, unknown>) => Promise<unknown>;

export function createActionClient(): Record<string, ActionFn> {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        return async (args: Record<string, unknown> = {}) => {
          let res: Response;
          try {
            res = await fetch("/api", {
              method: "POST",
              credentials: "same-origin",
              headers: {
                "content-type": "application/json",
                // Header khusus: permintaan lintas situs (CSRF) tidak bisa
                // memasang header ini tanpa preflight yang akan ditolak.
                "x-ptr-request": "1",
              },
              body: JSON.stringify({ action: prop, args }),
            });
          } catch {
            throw new Error("Tidak bisa menghubungi server, periksa koneksi lalu coba lagi");
          }
          const data = (await res.json().catch(() => null)) as
            | { result?: unknown; error?: { message?: string } }
            | null;
          if (!res.ok || !data || data.error) {
            const pesan = data?.error?.message || "Terjadi kesalahan, coba lagi";
            const err = new Error(pesan) as Error & { status?: number };
            err.status = res.status;
            /* Sesi ditolak server (401: idle >20 menit / sesi terhapus /
               akun dinonaktifkan) pada request terautentikasi mana pun:
               beri tahu App lewat event supaya langsung kembali ke layar
               login, bukan layar error generik "Gagal memuat data."
               (Zan, 13 Des 2026). Login/register/logout dikecualikan —
               401 di sana bukan sesi yang berakhir. */
            if (res.status === 401 && !["login", "register", "logout"].includes(prop)) {
              window.dispatchEvent(
                new CustomEvent("ptr-sesi-berakhir", { detail: { pesan } }),
              );
            }
            throw err;
          }
          return data.result;
        };
      },
    },
  ) as Record<string, ActionFn>;
}

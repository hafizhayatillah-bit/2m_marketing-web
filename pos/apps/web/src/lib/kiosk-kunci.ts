/**
 * Kunci layar untuk kiosk swalayan (cabang dengan setelan `swalayan` menyala, lihat `useKioskMode()`).
 * Cabang yang masih dilayani petugas TIDAK memanggil ini, jadi layarnya tetap berperilaku seperti
 * browser biasa.
 *
 * - tanpa menu tekan-lama / klik kanan, tanpa zoom (pinch, Ctrl+scroll, Ctrl +/-/0), tanpa drag gambar,
 *   tanpa Ctrl+P/S/O dari keyboard (`window.print()` untuk struk tetap jalan, lihat WP-07);
 * - fullscreen otomatis saat sentuhan pertama bila dibuka di browser biasa (Chrome --kiosk sudah penuh);
 * - Wake Lock supaya layar tidak mati, diminta ulang setiap halaman terlihat lagi;
 * - muat ulang sekali sehari jam 04.00 bila kiosk sedang sepi (cegah memori menumpuk).
 *
 * CSS pendukung hanya lewat kelas `html.kiosk-kunci` (lihat `preview.css`), yang dipasang dan dilepas
 * oleh fungsi ini. Mengembalikan fungsi pelepas: semua listener, timer, dan kelas dibersihkan.
 *
 * Port dari `web2m-kiosk` (`src/lib/kiosk/kunci.ts`, commit e6b3872) dan `kiosk-web` (`lockDownKiosk`).
 */
export const KUNCI_MUAT_ULANG_KEY = 'kiosk-muat-ulang-harian';
const KUNCI_JAM_MUAT_ULANG = 4;
const KUNCI_CEK_MS = 30 * 60_000;
/** Tombol yang diblokir bila ditekan bersama Ctrl/Cmd: zoom (+ - = 0), cetak, simpan, buka. */
const KUNCI_TOMBOL = ['+', '-', '=', '0', 'p', 's', 'o'];

/** Perlu muat ulang harian sekarang? Murni (tanpa efek samping) supaya mudah dites. */
export function perluMuatUlangHarian(sekarang: Date, terakhir: string | null): boolean {
  return sekarang.getHours() === KUNCI_JAM_MUAT_ULANG && terakhir !== sekarang.toDateString();
}

export function kunciKiosk(opsi: { bolehMuatUlang: () => boolean }): () => void {
  const lepas: (() => void)[] = [];
  const pasang = <K extends keyof WindowEventMap>(
    jenis: K,
    fn: (e: WindowEventMap[K]) => void,
    o?: AddEventListenerOptions,
  ) => {
    window.addEventListener(jenis, fn, o);
    lepas.push(() => window.removeEventListener(jenis, fn, o));
  };
  const cegah = (e: Event) => e.preventDefault();

  document.documentElement.classList.add('kiosk-kunci');
  lepas.push(() => document.documentElement.classList.remove('kiosk-kunci'));

  pasang('contextmenu', cegah);
  pasang('dragstart', cegah);
  // gesturestart hanya ada di Safari; aman diabaikan di Chrome.
  window.addEventListener('gesturestart', cegah);
  lepas.push(() => window.removeEventListener('gesturestart', cegah));
  pasang('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  pasang('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  pasang('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && KUNCI_TOMBOL.includes(e.key.toLowerCase())) e.preventDefault();
  });

  // Fullscreen hanya boleh diminta setelah ada sentuhan.
  const sudahPenuh = () =>
    !!document.fullscreenElement ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.innerHeight >= window.screen.height - 1;
  pasang('pointerdown', () => {
    if (!sudahPenuh() && document.fullscreenEnabled) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
  }, { capture: true });

  // Wake Lock dilepas browser saat tab tersembunyi, jadi diminta ulang setiap terlihat lagi.
  type Kunci = { release: () => Promise<void> };
  type NavWake = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Kunci> } };
  let kunciLayar: Kunci | null = null;
  const tetapNyala = () => {
    if (document.visibilityState !== 'visible') return;
    (navigator as NavWake).wakeLock?.request('screen').then((k) => { kunciLayar = k; }).catch(() => {});
  };
  tetapNyala();
  document.addEventListener('visibilitychange', tetapNyala);
  lepas.push(() => {
    document.removeEventListener('visibilitychange', tetapNyala);
    kunciLayar?.release().catch(() => {});
  });

  // Muat ulang harian: jam 04.00, saat terlihat dan sepi, paling banyak sekali per hari.
  const t = setInterval(() => {
    if (document.visibilityState !== 'visible' || !opsi.bolehMuatUlang()) return;
    const sekarang = new Date();
    let terakhir: string | null = null;
    try { terakhir = localStorage.getItem(KUNCI_MUAT_ULANG_KEY); } catch { /* storage diblokir: tetap muat ulang */ }
    if (!perluMuatUlangHarian(sekarang, terakhir)) return;
    try { localStorage.setItem(KUNCI_MUAT_ULANG_KEY, sekarang.toDateString()); } catch { /* abaikan */ }
    window.location.reload();
  }, KUNCI_CEK_MS);
  lepas.push(() => clearInterval(t));

  return () => lepas.forEach((f) => f());
}

'use client';
import { ProdImg } from '@/components/prod-img';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { rp } from '@/lib/fmt';

interface L { name: string; img?: string | null; unit: string; qty: number; price: number }
interface Cart { customer: string | null; items: number; subtotal: number; total: number; lines: L[] }

/**
 * Layar pelanggan (monitor kedua, F11 untuk layar penuh, landscape 1920x1080).
 * Mengikuti keranjang kasir secara langsung lewat BroadcastChannel (tab/jendela di perangkat yang sama).
 */
export default function CustomerDisplayPage() {
  const [cart, setCart] = useState<Cart>({ customer: null, items: 0, subtotal: 0, total: 0, lines: [] });
  const [thanks, setThanks] = useState<{ total: number; change: number } | null>(null);
  const [qris, setQris] = useState<{ img: string; total: number } | null>(null);

  useEffect(() => {
    if (!('BroadcastChannel' in window)) return;
    const ch = new BroadcastChannel('kasir-display');
    let t: ReturnType<typeof setTimeout> | undefined;
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data as { type: string } & Partial<Cart> & { change?: number; total?: number };
      if (m.type === 'cart') { setThanks(null); setCart(m as Cart); }
      if (m.type === 'qris') { const q = m as unknown as { img: string | null; total: number }; setQris(q.img ? { img: q.img, total: q.total } : null); }
      if (m.type === 'thanks') { setQris(null); setThanks({ total: m.total ?? 0, change: m.change ?? 0 }); clearTimeout(t); t = setTimeout(() => setThanks(null), 9000); }
    };
    return () => { ch.close(); clearTimeout(t); };
  }, []);

  const waiting = cart.lines.length === 0 && !thanks;
  return (
    <main className="cdsp">
      <section className="cd-l">
        <Image src="/logo-2m-full.png" alt="Logo 2M Sembako" width={96} height={96} priority className="pop" style={{ borderRadius: 16 }} />
        <h1>{thanks ? 'Terima kasih sudah belanja!' : 'Selamat datang di 2M Sembako'}</h1>
        <p>{thanks ? 'Sampai jumpa lagi.' : cart.customer ? `Halo, ${cart.customer}` : 'Silakan menuju kasir.'}</p>
        <div className="cd-bn">
          <b>Belanja hemat, harga grosir</b>
          Beli lebih banyak, harga otomatis lebih murah.
        </div>
      </section>

      <section className="cd-r">
        {qris && !thanks ? (
          <div className="m-auto flex flex-col items-center gap-3 text-center">
            <p className="text-[clamp(18px,2vw,36px)] font-bold">Scan untuk bayar</p>
            <img src={qris.img} alt="QRIS" style={{ width: 'min(46vh, 420px)', height: 'min(46vh, 420px)', background: '#fff', padding: 12, borderRadius: 18 }} />
            <p className="tnum text-[clamp(28px,3.4vw,64px)] font-extrabold text-brand">{rp(qris.total)}</p>
            <p className="text-muted">Pembayaran terdeteksi otomatis</p>
          </div>
        ) : thanks ? (
          <div className="m-auto flex flex-col items-center gap-3 text-center">
            <p className="text-[clamp(18px,2vw,36px)] text-ink-2">Total belanja</p>
            <p className="tnum text-[clamp(40px,5vw,100px)] font-extrabold text-brand">{rp(thanks.total)}</p>
            {thanks.change > 0 && <p className="rounded-2xl bg-success-50 px-8 py-4 text-[clamp(20px,2.4vw,44px)] font-bold text-success">Kembalian {rp(thanks.change)}</p>}
          </div>
        ) : (<>
          <h2>Belanjaan Anda</h2>
          <div className="cd-list">
            {waiting && <p className="m-auto p-8 text-center text-[clamp(15px,1.4vw,26px)] text-muted">Belum ada barang.</p>}
            {cart.lines.map((l, i) => (
              <div key={`${l.name}-${l.unit}-${i}`} className="cd-line" style={{ gridTemplateColumns: 'auto 1fr auto', columnGap: 12 }}>
                <span style={{ gridRow: '1 / 3', gridColumn: 1, alignSelf: 'center' }}><ProdImg src={l.img} name={l.name} size={56} radius={10} i={i} /></span>
                <span className="font-semibold" style={{ gridColumn: 2 }}>{l.name}</span>
                <b style={{ gridColumn: 3 }}>{rp(l.qty * l.price)}</b>
                <small style={{ gridColumn: 2 }}>{l.qty} {l.unit} × {rp(l.price)}</small>
              </div>
            ))}
          </div>
          <div className="cd-tot">
            <div className="row between"><span>{cart.items} item</span><span>{rp(cart.subtotal)}</span></div>
            <div className="big"><span>Total</span><b>{rp(cart.total)}</b></div>
          </div>
        </>)}
      </section>
    </main>
  );
}

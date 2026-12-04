/* Foto produk dari Master Barang. Tanpa foto → huruf awal di kotak berwarna (seperti preview). */
const PAST = ['var(--brand-50)', 'var(--success-50)', 'var(--warning-50)', 'var(--accent-50)', 'var(--canvas)'];

export function ProdImg({ src, name, size, h, radius = 10, i = 0 }: { src?: string | null; name: string; size?: number; h?: number; radius?: number; i?: number }) {
  const box: React.CSSProperties = { width: size ?? '100%', height: h ?? size ?? 96, borderRadius: radius, flexShrink: 0, overflow: 'hidden', background: PAST[i % 5], display: 'flex', alignItems: 'center', justifyContent: 'center' };
  if (src) return <span style={box}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={src} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></span>;
  return <span style={{ ...box, color: 'var(--brand)', fontWeight: 800, fontSize: Math.max(14, Math.round(((h ?? size ?? 96) as number) * 0.4)) }} aria-hidden="true">{name.replace(/^\(.*?\)\s*/, '').charAt(0).toUpperCase()}</span>;
}

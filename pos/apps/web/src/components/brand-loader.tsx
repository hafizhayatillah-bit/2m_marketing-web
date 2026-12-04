/** Loader khas 2M: 4 kotak merah berkedip bergantian (dipakai untuk loading > 1 detik). */
export function BrandLoader({ label, size = 12 }: { label?: string; size?: number }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
      <div className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="rounded-[3px] bg-accent"
            style={{ width: size, height: size, animation: `blink2m 1s ease-in-out ${i * 0.15}s infinite` }}
          />
        ))}
      </div>
      {label ? <span className="text-sm text-muted">{label}</span> : <span className="sr-only">Memuat</span>}
    </div>
  );
}

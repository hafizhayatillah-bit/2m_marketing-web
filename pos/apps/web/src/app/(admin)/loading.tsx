/** Skeleton saat halaman admin sedang dimuat. */
export default function Loading() {
  return (
    <div className="content" style={{ padding: 0 }} aria-busy="true" aria-label="Memuat halaman">
      <div className="skeleton h-8 w-72" />
      <div className="skeleton h-4 w-48" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3.5">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-[104px]" />)}
      </div>
      <div className="skeleton h-[280px]" />
    </div>
  );
}

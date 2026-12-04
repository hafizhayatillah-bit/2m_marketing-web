'use client';
import { usePager } from '@/components/pager';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { useSession } from '@/lib/session';
import { FormDrawer, Modal, Msg } from '@/components/ui';

interface Dev { id: string; branchId: string; name: string; paperMm?: number; isActive: boolean; paired: boolean; pairedAt: string | null; lastSeenAt: string | null; codePending: boolean }
interface Code { id: string; name: string; code: string; expiresAt: string }
const ago = (s: string | null) => { if (!s) return 'Belum pernah'; const m = Math.round((Date.now() - new Date(s).getTime()) / 60000); return m < 1 ? 'Baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`; };

export default function KioskPage() {
  const { me } = useSession();
  const [rows, setRows] = useState<Dev[]>([]);
  const [form, setForm] = useState<null | { d?: Dev }>(null);
  const [code, setCode] = useState<Code | null>(null);
  const [ask, setAsk] = useState<null | { d: Dev; kind: 'code' | 'del' }>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Dev[]>('/commerce/devices').then(setRows).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); }, [load]);
  const bn = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const run = async (fn: () => Promise<unknown>, t: string) => { try { await fn(); setMsg({ t, ok: true }); void load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const pg = usePager(rows, 'perangkat');
  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div><h1 className="h1">Perangkat Kiosk</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Daftar layar kiosk di toko. Tiap perangkat dihubungkan sekali memakai kode pairing 6 digit, lalu otomatis membuka katalog cabangnya.</p></div>
        <div className="row"><a className="btn withic" href="/kiosk" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Buka layar kiosk</a><button className="btn withic" onClick={() => exportCsv('perangkat-kiosk', ['Perangkat', 'Cabang', 'Status pairing', 'Terakhir online', 'Aktif'], rows.map((d) => [d.name, bn(d.branchId), d.paired ? 'Terpasang' : d.codePending ? 'Menunggu pairing' : 'Belum', ago(d.lastSeenAt), d.isActive ? 'Ya' : 'Tidak']))}><I n="download" />Export Excel</button><button className="btn btn-blue withic" onClick={() => setForm({})}><I n="plus" />Tambah perangkat</button></div>
      </div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 760 }}>
          <thead><tr><th>Perangkat</th><th>Cabang</th><th>Kode pairing</th><th>Terakhir online</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((d) => { const on = !!d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 120_000; return (
              <tr key={d.id}>
                <td><b>{d.name}</b><br /><span className="hint">KD-{d.id.slice(-4).toUpperCase()} · struk {d.paperMm ?? 58} mm</span></td><td>{bn(d.branchId)}</td>
                <td>{d.paired ? <span className="hint">Terpasang{d.pairedAt ? ` ${new Date(d.pairedAt).toLocaleDateString('id-ID')}` : ''}</span> : d.codePending ? <span className="hint">Menunggu pairing</span> : <span className="hint">Belum ada kode</span>}</td>
                <td>{ago(d.lastSeenAt)}</td>
                <td>{!d.isActive ? <span className="pill st-red">Nonaktif</span> : on ? <span className="pill st-on">Online</span> : <span className="pill st-off">Offline</span>}</td>
                <td className="act"><Act label="Ubah" onClick={() => setForm({ d })} /><Act label="Kode baru" onClick={() => setAsk({ d, kind: 'code' })} /><Act label="Hapus" onClick={() => setAsk({ d, kind: 'del' })} /></td>
              </tr>
            ); })}
            {rows.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 36 }}>Belum ada perangkat kiosk.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>
      {form && (
        <FormDrawer title={form.d ? 'Ubah perangkat' : 'Tambah perangkat kiosk'} saveLabel={form.d ? 'Simpan' : 'Buat kode pairing'} onClose={() => setForm(null)}
          initial={{ name: form.d?.name ?? '', branchId: form.d?.branchId ?? me.branches[0]?.id ?? '', paperMm: String(form.d?.paperMm ?? 58) }}
          fields={[{ key: 'name', label: 'Nama perangkat', required: true }, { key: 'branchId', label: 'Cabang', type: 'select', options: me.branches.map((b) => ({ value: b.id, label: bn(b.id) })) }, { key: 'paperMm', label: 'Lebar kertas struk', type: 'select', options: [{ value: '58', label: '58 mm' }, { value: '80', label: '80 mm' }] }]}
          onSave={async (v) => { if (form.d) { await api(`/commerce/devices/${form.d.id}/rename`, { method: 'POST', json: { name: v.name, branchId: v.branchId, paperMm: Number(v.paperMm) } }); setMsg({ t: 'Perangkat diperbarui', ok: true }); } else { const c = await api<Code>('/commerce/devices', { method: 'POST', json: { name: v.name, branchId: v.branchId } }); if (v.paperMm === '80') await api(`/commerce/devices/${c.id}/rename`, { method: 'POST', json: { paperMm: 80 } }); setCode(c); } void load(); }} />
      )}
      {ask && (
        <Modal title={ask.kind === 'code' ? `Buat kode pairing baru untuk ${ask.d.name}?` : `Hapus ${ask.d.name}?`} onClose={() => setAsk(null)}
          footer={<><button className="btn" onClick={() => setAsk(null)}>Batal</button><button className={`btn ${ask.kind === 'del' ? 'btn-red' : 'btn-blue'}`} onClick={() => void run(async () => { if (ask.kind === 'code') setCode(await api<Code>(`/commerce/devices/${ask.d.id}/code`, { method: 'POST' })); else await api(`/commerce/devices/${ask.d.id}/delete`, { method: 'POST' }); setAsk(null); }, ask.kind === 'code' ? 'Kode baru dibuat' : 'Perangkat dihapus')}>{ask.kind === 'code' ? 'Buat kode baru' : 'Hapus'}</button></>}>
          <p style={{ margin: 0 }}>{ask.kind === 'code' ? 'Layar kiosk yang sedang terpasang akan keluar dan harus memasukkan kode baru. Kode hanya berlaku untuk satu kali pairing.' : 'Layar kiosk ini akan keluar dan harus dipasangkan ulang dengan kode baru. Riwayat pesanan kiosk tetap ada.'}</p>
        </Modal>
      )}
      {code && (
        <Modal title={`Kode pairing · ${code.name}`} onClose={() => setCode(null)} footer={<button className="btn btn-blue" onClick={() => setCode(null)}>Selesai</button>}>
          <p className="muted" style={{ margin: 0 }}>Masukkan kode ini di layar kiosk (alamat /kiosk). Sekali pakai, berlaku sampai {new Date(code.expiresAt).toLocaleString('id-ID')}. Kode hanya tampil sekali ini.</p>
          <span className="kcode" style={{ alignSelf: 'center', background: 'var(--brand-50)' }}>{code.code}</span>
        </Modal>
      )}
    </>
  );
}

'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconBtn, Modal, Btn } from '@/components/ui';
import { IconClock, IconKey, IconLogout, IconMinus, IconMonitor, IconPause, IconPlus, IconPrint, IconScan, IconTrash } from '@/components/icons';
import type { Role } from '@/lib/api';
import { api, ApiError } from '@/lib/api';
import { ProdImg } from '@/components/prod-img';
import { InvoiceDialog } from '@/components/invoice-dialog';
import { backoffMs, filterCatalog, offlineNo } from '@/lib/offline-rules';
import { kvGet, kvSet, nextOfflineSeq, outboxAdd, outboxAll, outboxRemove } from '@/lib/offline';
import { rp, roundUp100, unitPrice, type Tier, type UnitRow } from '@/lib/fmt';
import { SessionProvider, useSession } from '@/lib/session';

const ALL_ROLES: Role[] = ['SUPERADMIN', 'KEPALA_CABANG', 'KASIR'];
const SHORTCUTS: [string, string][] = [['F2', 'Cari'], ['F3', 'Ditahan'], ['F4', 'Pelanggan'], ['F6', 'Kas'], ['F7', 'Laporan X'], ['F8', 'Bayar'], ['F9', 'Tahan'], ['F10', 'Tutup shift'], ['Esc', 'Tutup']];
const DENOMS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];

interface CatProd { id: string; code: string; name: string; img?: string | null; barcode: string | null; baseUnit: string; available: number; units: UnitRow[]; subCategory?: { name: string } | null }
interface Cust { id: string; name: string; phone: string | null; category: 'KONSUMEN' | 'WARUNG' | 'REKAN' }
interface Line { p: CatProd; unitName: string; qty: number; override?: number }
interface Held { id: string; at: string; cust: Cust | null; cart: Line[]; server?: boolean; expiresAt?: string }
interface HeldRow { id: string; createdAt: string; customer: Cust | null; cart: Line[]; expiresAt: string }
interface XRep { expectedCash: number; flow: { openingCash: number; cashSales: number; cashIn: number; cashOut: number; deposit: number; cashRefunds: number } }
type Method = 'TUNAI' | 'QRIS' | 'TRANSFER' | 'PIUTANG' | 'CAMPURAN';
type Ov = null | 'pay' | 'receipt' | 'held' | 'kas' | 'menu' | 'xrep' | 'close';
const METHOD_LABEL: Record<Method, string> = { TUNAI: 'Tunai', QRIS: 'QRIS', TRANSFER: 'Transfer', PIUTANG: 'Piutang', CAMPURAN: 'Campuran' };
const num = (s: string) => Number(s.replace(/\D/g, '')) || 0;
const hhmm = (d: string | Date) => new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

const inp = 'inp';

/** Hitung uang per pecahan (dipakai buka & tutup shift). */
function Denoms({ value, onChange }: { value: Record<number, string>; onChange: (v: Record<number, string>) => void }) {
  const total = DENOMS.reduce((s, d) => s + d * num(value[d] ?? ''), 0);
  return (
    <>
      <div className="denoms">
        {DENOMS.map((d) => (
          <label className="dn" key={d}>
            <span>{d >= 1000 ? `${d / 1000}rb` : d}</span>
            <input inputMode="numeric" placeholder="0" value={value[d] ?? ''} onChange={(e) => onChange({ ...value, [d]: e.target.value.replace(/\D/g, '') })} aria-label={`Jumlah lembar/keping ${rp(d)}`} />
            <b>{rp(d * num(value[d] ?? ''))}</b>
          </label>
        ))}
      </div>
      <div className="row between" style={{ fontSize: 15 }}><span>Total dihitung</span><b style={{ fontSize: 20, color: 'var(--brand)' }}>{rp(total)}</b></div>
    </>
  );
}
const denomTotal = (v: Record<number, string>) => DENOMS.reduce((s, d) => s + d * num(v[d] ?? ''), 0);

function KasirShell() {
  const { me, logout } = useSession();
  const scanRef = useRef<HTMLInputElement>(null);
  const custRef = useRef<HTMLInputElement>(null);
  const [online, setOnline] = useState(true);
  const [forceOffline, setForceOffline] = useState(false);
  const [queue, setQueue] = useState(0);
  const [syncMsg, setSyncMsg] = useState('');
  const offline = !online || forceOffline;
  // Cabang kasir: bisa dipilih bila user punya akses lebih dari satu cabang (diingat di perangkat ini).
  const [bid, setBid] = useState<string>(() => { try { return localStorage.getItem('kasir:branch') ?? ''; } catch { return ''; } });
  const branch = me.branches.find((b) => b.id === bid) ?? me.branches.find((b) => b.id === me.homeBranchId) ?? me.branches[0];
  const branchId = branch?.id ?? '';

  const [shift, setShift] = useState<{ id: string; openedAt?: string } | null | undefined>(undefined);
  const [terminal, setTerminal] = useState('1');
  const [denOpen, setDenOpen] = useState<Record<number, string>>({});
  const [q, setQ] = useState('');
  const [kat, setKat] = useState('');
  const [prods, setProds] = useState<CatProd[]>([]);
  const [cart, setCart] = useState<Line[]>([]);
  const [held, setHeld] = useState<Held[]>([]);
  const [cust, setCust] = useState<Cust | null>(null);
  const [custQ, setCustQ] = useState('');
  const [custRes, setCustRes] = useState<Cust[]>([]);
  const [toCab, setToCab] = useState(false);
  const [cabs, setCabs] = useState<{ id: string; name: string }[]>([]);
  const [ov, setOv] = useState<Ov>(null);
  const [method, setMethod] = useState<Method>('TUNAI');
  const [cash, setCash] = useState('');
  const [mix, setMix] = useState<{ m: Exclude<Method, 'CAMPURAN'>; amt: string }[]>([{ m: 'TUNAI', amt: '' }, { m: 'QRIS', amt: '' }]);
  const [qrOk, setQrOk] = useState(false);
  // QRIS: payment gateway (QR dinamis, lunas otomatis) atau QRIS statis toko (konfirmasi manual).
  const [qmode, setQmode] = useState<{ gateway: boolean; provider: string; staticQr: string | null }>({ gateway: false, provider: 'manual', staticQr: null });
  const [qStatic, setQStatic] = useState(false);
  const [qr, setQr] = useState<null | { ref: string; qr: string | null; expiresAt: string; amount: number; status: string }>(null);
  const [qErr, setQErr] = useState('');
  const [qNonce, setQNonce] = useState(0);
  const [msg, setMsg] = useState<{ t: string; ok: boolean }>({ t: '', ok: false });
  const [toast, setToast] = useState('');
  const [done, setDone] = useState<{ id: string; invoiceNo: string; total: number; change: number; custPhone: string | null } | null>(null);
  const [printId, setPrintId] = useState('');
  const [xr, setXr] = useState<XRep | null>(null);
  const [kas, setKas] = useState<{ type: 'MASUK' | 'KELUAR' | 'SETOR'; amount: string; note: string }>({ type: 'KELUAR', amount: '', note: '' });
  const [denClose, setDenClose] = useState<Record<number, string>>({});
  const [step, setStep] = useState(1);
  const [reason, setReason] = useState('');
  const [left, setLeft] = useState('');
  const [pin, setPin] = useState('');
  const [lastLeft, setLastLeft] = useState<number | null>(null);
  const chan = useRef<BroadcastChannel | null>(null);

  // ---- Global Settings yang berlaku di kasir ----
  const [cfg, setCfg] = useState<Record<string, unknown>>({});
  useEffect(() => { api<typeof qmode>('/sales/qris/mode').then(setQmode).catch(() => undefined); }, []);
  // PIN Saya untuk Kasir yang diberi izin Konfirmasi bayar kiosk (WP-08).
  const [pinKasir, setPinKasir] = useState(false);
  useEffect(() => { if (me.role === 'KASIR') api<{ canSetPin?: boolean }>('/auth/pin').then((r) => setPinKasir(r.canSetPin === true)).catch(() => undefined); }, [me.role]);
  useEffect(() => { api<{ key: string; value: unknown }[]>('/settings').then((r) => setCfg(Object.fromEntries(r.map((x) => [x.key, x.value])))).catch(() => undefined); }, []);
  const fixedPrice = cfg.price_input_disabled === true;
  const discMode = String(cfg.discount_controls_mode ?? 'force_disabled');
  const canDiscount = discMode === 'enabled' || (discMode === 'conditionally_disabled' && me.role !== 'KASIR');
  const cartLock = cfg.cart_lock_enabled === true;
  const qtyLock = cartLock || cfg.quantity_controls_lock === true;
  const rmLock = cartLock || cfg.remove_item_lock === true;
  const discLock = cartLock || cfg.discount_controls_lock === true;
  const scanLock = cartLock || cfg.qr_scanner_lock !== false;
  const addBranch = Math.max(0, Number(cfg.additional_branch_price ?? 0) || 0);
  const drawerLimit = Number(cfg.drawer_limit ?? 0) || 0;
  const [disc, setDisc] = useState('');
  const [payScan, setPayScan] = useState('');
  const [drawerOver, setDrawerOver] = useState(false);

  const tier: Tier = cust?.category === 'REKAN' ? 'REKAN' : cust?.category === 'WARUNG' ? 'WARUNG' : 'RETAIL';
  const priceOf = useCallback((l: Line) => {
    const u = l.p.units.find((x) => x.unitName === l.unitName)!;
    if (l.override !== undefined && !fixedPrice) return l.override;
    if (toCab && addBranch > 0) return u.costPrice + addBranch * u.conversion; // jual ke cabang lain: modal + biaya tambahan
    return unitPrice(u, tier, l.qty);
  }, [tier, fixedPrice, toCab, addBranch]);
  const costOf = (l: Line) => l.p.units.find((x) => x.unitName === l.unitName)?.costPrice ?? 0;
  const subtotal = cart.reduce((s, l) => s + priceOf(l) * l.qty, 0);
  const discount = canDiscount ? Math.min(num(disc), subtotal) : 0;
  const total = roundUp100(subtotal - discount);
  useEffect(() => { if (cart.length === 0) setDisc(''); }, [cart.length]);
  const belowCost = cart.some((l) => l.override !== undefined && !fixedPrice && l.override < costOf(l));
  const items = cart.reduce((s, l) => s + l.qty, 0);
  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2600); };

  // ---- Tampilan pelanggan (jendela lain) ikut keranjang secara langsung ----
  useEffect(() => { if ('BroadcastChannel' in window) { chan.current = new BroadcastChannel('kasir-display'); return () => chan.current?.close(); } }, []);
  useEffect(() => {
    chan.current?.postMessage({ type: 'cart', customer: cust?.name ?? null, items, subtotal, total, lines: cart.map((l) => ({ name: l.p.name, img: l.p.img ?? null, unit: l.unitName, qty: l.qty, price: priceOf(l) })) });
  }, [cart, cust, items, subtotal, total, priceOf]);

  useEffect(() => {
    scanRef.current?.focus();
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  const loadShift = useCallback(async () => {
    if (!branchId) return;
    try {
      const s = await api<{ id: string; openedAt?: string } | null>(`/sales/shifts/current?branchId=${branchId}`);
      setShift(s ?? null); void kvSet(`shift:${branchId}`, s ?? null);
    } catch (e) {
      // Server menjawab (bukan putus jaringan) → percaya server: tidak ada shift. Cache hanya dipakai saat offline.
      if (e instanceof ApiError) setShift(null);
      else setShift((await kvGet<{ id: string } | null>(`shift:${branchId}`)) ?? null);
    }
  }, [branchId]);
  useEffect(() => { void loadShift(); }, [loadShift]);
  useEffect(() => { if (branchId) api<{ leftInDrawer: number | null }>(`/sales/shifts/last-left?branchId=${branchId}&terminal=${terminal}`).then((r) => setLastLeft(r.leftInDrawer)).catch(() => setLastLeft(null)); }, [branchId, terminal, shift]);
  // Draft Invoice: transaksi ditahan disimpan di server (stok dikunci). Saat offline jatuh ke penyimpanan perangkat.
  const loadHeld = useCallback(async () => {
    if (!branchId) return;
    const local = (await kvGet<Held[]>(`held:${branchId}`)) ?? [];
    try { const rows = await api<HeldRow[]>(`/sales/held?branchId=${branchId}`); setHeld([...rows.map((r) => ({ id: r.id, at: r.createdAt, cust: r.customer, cart: r.cart, server: true, expiresAt: r.expiresAt })), ...local]); }
    catch { setHeld(local); }
  }, [branchId]);
  useEffect(() => { void loadHeld(); }, [loadHeld]);
  const saveHeld = (h: Held[]) => { setHeld(h); void kvSet(`held:${branchId}`, h); };

  useEffect(() => {
    if (!branchId) return;
    const t = setTimeout(async () => {
      const local = async () => filterCatalog((await kvGet<CatProd[]>(`catalog:${branchId}`)) ?? [], q);
      if (offline) return setProds(await local());
      try {
        setProds(await api<CatProd[]>(`/sales/catalog?branchId=${branchId}&q=${encodeURIComponent(q)}`));
        if (!q) void kvSet(`catalog:${branchId}`, await api<CatProd[]>(`/sales/catalog?branchId=${branchId}&q=`));
      } catch { setProds(await local()); }
    }, 200);
    return () => clearTimeout(t);
  }, [branchId, q, offline]);
  useEffect(() => { if (toCab && cabs.length === 0) void api<{ id: string; name: string }[]>('/sales/partner-branches').then((r) => setCabs(r.filter((c) => c.id !== branchId))); }, [toCab, cabs.length, branchId]);
  useEffect(() => {
    if (custQ.replace(/\D/g, '').length < 4) return setCustRes([]);
    const t = setTimeout(() => { void api<Cust[]>(`/sales/customers?q=${custQ}`).then(setCustRes).catch(() => setCustRes([])); }, 250);
    return () => clearTimeout(t);
  }, [custQ]);

  const refreshQueue = useCallback(async () => setQueue((await outboxAll()).length), []);
  const syncNow = useCallback(async () => {
    const all = await outboxAll();
    setQueue(all.length);
    const due = all.filter((x) => x.nextTryAt <= Date.now()).slice(0, 50);
    if (due.length === 0) return;
    try {
      const res = await api<{ clientUuid: string; ok: boolean; flagged?: boolean; error?: string }[]>('/sales/sync', { method: 'POST', json: { sales: due.map((d) => ({ ...d.payload, offlineNo: d.offlineNo, at: d.at })) } });
      let flagged = 0, failed = 0;
      for (const r of res) {
        const item = due.find((d) => d.clientUuid === r.clientUuid);
        if (!item) continue;
        if (r.ok) { await outboxRemove(item.clientUuid); if (r.flagged) flagged++; }
        else { failed++; await outboxAdd({ ...item, attempts: item.attempts + 1, nextTryAt: Date.now() + backoffMs(item.attempts + 1), lastError: r.error }); }
      }
      setSyncMsg(failed ? `${failed} transaksi gagal sinkron (akan dicoba lagi)` : flagged ? `Tersinkron. ${flagged} transaksi membuat stok minus, cek stok.` : `${res.length} transaksi offline tersinkron`);
    } catch { /* server belum terjangkau: antrean tetap aman di perangkat */ }
    setQueue((await outboxAll()).length);
  }, []);
  useEffect(() => { void refreshQueue(); if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined); }, [refreshQueue]);
  useEffect(() => { if (offline) { setCust(null); setToCab(false); } }, [offline]);
  useEffect(() => {
    if (offline) return;
    void syncNow();
    const t = setInterval(() => void syncNow(), 20_000);
    return () => clearInterval(t);
  }, [offline, syncNow]);

  const add = (p: CatProd, unitName = p.baseUnit) => {
    setMsg({ t: '', ok: false });
    setCart((c) => {
      const i = c.findIndex((l) => l.p.id === p.id && l.unitName === unitName);
      return i >= 0 ? c.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l)) : [...c, { p, unitName, qty: 1 }];
    });
  };
  const onScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !q.trim()) return;
    const v = q.trim();
    const exact = prods.find((p) => p.barcode === v || p.code === v) ?? (prods.length === 1 ? prods[0] : undefined);
    if (exact) { add(exact); setQ(''); } else flash(`Barcode/produk "${v}" tidak ditemukan`);
  };
  const setLine = (i: number, patch: Partial<Line>) => setCart((c) => c.map((l, j) => (j === i ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));

  const openShift = async () => {
    const t = denomTotal(denOpen);
    try { await api('/sales/shifts/open', { method: 'POST', json: { branchId, terminal, openingCash: t } }); setDenOpen({}); await loadShift(); setMsg({ t: '', ok: false }); }
    catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  const pickCab = async (id: string) => {
    if (!id) return setCust(null);
    try { setCust(await api<Cust>(`/sales/customers/branch/${id}`, { method: 'POST' })); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  const [nc, setNc] = useState<{ name: string; cc: string; phone: string; address: string; note: string; err: string } | null>(null);
  const registerCust = () => { const d = custQ.replace(/\D/g, ''); setNc({ name: /\d/.test(custQ) ? '' : custQ.trim(), cc: '62', phone: d.replace(/^(62|0)/, ''), address: '', note: '', err: '' }); };
  const saveCust = async () => {
    if (!nc) return;
    const d = nc.phone.replace(/\D/g, '').replace(nc.cc === '62' ? /^(62|0)+/ : /^0+/, '');
    if (!nc.name.trim()) return setNc({ ...nc, err: 'Nama pelanggan wajib diisi' });
    if (d.length < 7) return setNc({ ...nc, err: 'Nomor telepon/WA wajib diisi (min. 7 digit)' });
    const phone = nc.cc === '62' ? `0${d}` : `${nc.cc}${d}`;
    try { const c = await api<Cust>('/sales/customers', { method: 'POST', json: { name: nc.name.trim(), phone, address: nc.address.trim() || undefined, note: nc.note.trim() || undefined, category: 'KONSUMEN' } }); setCust(c); setCustQ(''); setCustRes([]); setNc(null); }
    catch (e) { setNc({ ...nc, err: (e as Error).message }); }
  };

  const conv = (l: Line) => l.p.units.find((u) => u.unitName === l.unitName)?.conversion ?? 1;
  const holdCart = async () => {
    if (cart.length === 0) return;
    const lines = [...cart.reduce((m, l) => m.set(l.p.id, (m.get(l.p.id) ?? 0) + l.qty * conv(l)), new Map<string, number>())].map(([productId, qty]) => ({ productId, qty }));
    if (!offline) {
      try { await api('/sales/held', { method: 'POST', json: { branchId, terminal, customer: cust, cart, total, lines } }); }
      catch (e) { setMsg({ t: (e as Error).message, ok: false }); return; }
    } else {
      saveHeld([{ id: crypto.randomUUID(), at: new Date().toISOString(), cust, cart }, ...held.filter((h) => !h.server)]);
    }
    setCart([]); setCust(null); setToCab(false); flash(offline ? 'Transaksi ditahan di perangkat (stok tidak dikunci saat offline)' : 'Transaksi ditahan, stok dikunci (F3 untuk melanjutkan)');
    void loadHeld();
  };
  const dropHeld = async (h: Held) => {
    if (h.server) { try { await api(`/sales/held/${h.id}`, { method: 'DELETE' }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); return; } }
    else saveHeld(held.filter((x) => !x.server && x.id !== h.id));
    void loadHeld();
  };
  const resumeHeld = async (h: Held) => {
    if (cart.length > 0) { flash('Keranjang kasir masih berisi transaksi lain'); return; }
    await dropHeld(h);
    setCart(h.cart); setCust(h.cust); setOv(null);
  };

  const showX = async (to: Ov) => {
    if (!shift) return;
    try { setXr(await api<XRep>(`/sales/shifts/${shift.id}/x`)); setMsg({ t: '', ok: false }); setOv(to); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  const startClose = async () => { setStep(1); setDenClose({}); setReason(''); await showX('close'); };
  const closeShift = async () => {
    if (!shift) return;
    try {
      await api(`/sales/shifts/${shift.id}/close`, { method: 'POST', json: { countedCash: denomTotal(denClose), reason: reason || undefined, leftInDrawer: left === '' ? undefined : Number(left), pin: pin || undefined } });
      setLeft(''); setPin(''); setReason('');
      setOv(null); setShift(null); setStep(1);
    } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  const saveKas = async () => {
    if (!shift) return;
    const amount = num(kas.amount);
    if (!amount || (kas.type !== 'SETOR' && !kas.note.trim())) return setMsg({ t: 'Isi jumlah dan keterangan', ok: false });
    try { await api(`/sales/shifts/${shift.id}/cash`, { method: 'POST', json: { type: kas.type, amount, note: kas.note || undefined } }); setKas({ ...kas, amount: '', note: '' }); setOv(null); setMsg({ t: '', ok: false }); flash('Kas laci tercatat'); }
    catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };

  const received = method === 'TUNAI' ? num(cash) : total;
  const mixSum = mix.reduce((s, x) => s + num(x.amt), 0);
  const openPay = () => { if (cart.length === 0) return; setMethod('TUNAI'); setCash(''); setQrOk(false); setMix([{ m: 'TUNAI', amt: '' }, { m: 'QRIS', amt: '' }]); setMsg({ t: '', ok: false }); setOv('pay'); };
  const canPay = cart.length > 0 && (method === 'TUNAI' ? received >= total : method === 'QRIS' ? qrOk : method === 'CAMPURAN' ? mixSum >= total : method === 'PIUTANG' ? !!cust : true);

  const submit = async () => {
    if (offline) {
      if (method !== 'TUNAI') return setMsg({ t: 'Saat offline hanya bisa Tunai', ok: false });
      try {
        const seq = await nextOfflineSeq(terminal);
        const no = offlineNo(terminal, seq);
        const uuid = crypto.randomUUID();
        const payload = { clientUuid: uuid, branchId, lines: cart.map((l) => ({ productId: l.p.id, unitName: l.unitName, qty: l.qty, overridePrice: !fixedPrice ? l.override : undefined })), discount: discount || undefined, payments: [{ method: 'TUNAI', amount: received }] };
        await outboxAdd({ clientUuid: uuid, offlineNo: no, attempts: 0, nextTryAt: 0, payload, total, at: new Date().toISOString() });
        const cached = (await kvGet<CatProd[]>(`catalog:${branchId}`)) ?? [];
        const used = new Map<string, number>();
        for (const l of cart) used.set(l.p.id, (used.get(l.p.id) ?? 0) + l.qty * (l.p.units.find((u) => u.unitName === l.unitName)?.conversion ?? 1));
        const next = cached.map((p) => (used.has(p.id) ? { ...p, available: p.available - (used.get(p.id) ?? 0) } : p));
        await kvSet(`catalog:${branchId}`, next); setProds(filterCatalog(next, q));
        await refreshQueue();
        const d = { id: '', invoiceNo: `${no} (belum tersinkron)`, total, change: Math.max(0, received - total), custPhone: null };
        chan.current?.postMessage({ type: 'thanks', total, change: d.change });
        setDone(d); setCart([]); setCash(''); setDisc(''); setMsg({ t: '', ok: false }); setOv('receipt');
      } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
      return;
    }
    const payments = method === 'CAMPURAN' ? mix.filter((x) => num(x.amt) > 0).map((x) => ({ method: x.m, amount: num(x.amt) })) : [{ method: method as 'TUNAI' | 'QRIS' | 'TRANSFER' | 'PIUTANG', amount: method === 'TUNAI' ? received : total }];
    try {
      const r = await api<{ id: string; invoiceNo: string; total: number; change: number }>('/sales', { method: 'POST', json: {
        clientUuid: crypto.randomUUID(), branchId, customerId: cust?.id,
        lines: cart.map((l) => ({ productId: l.p.id, unitName: l.unitName, qty: l.qty, overridePrice: !fixedPrice ? l.override : undefined })),
        discount: discount || undefined,
        qrisRef: method === 'QRIS' && useGateway && qr?.status === 'PAID' ? qr.ref : undefined,
        payments,
      } });
      chan.current?.postMessage({ type: 'thanks', total: r.total, change: r.change });
      setDone({ ...r, custPhone: cust?.phone ?? null }); setCart([]); setCust(null); setToCab(false); setCash(''); setDisc(''); setMethod('TUNAI'); setOv('receipt');
      // Batas uang di laci (Global Settings): ingatkan setor ke brankas.
      if (drawerLimit > 0 && shift && payments.some((p) => p.method === 'TUNAI')) void api<{ expectedCash: number }>(`/sales/shifts/${shift.id}/x`).then((x) => { const over = x.expectedCash > drawerLimit; setDrawerOver(over); if (over) flash(`Uang di laci ${rp(x.expectedCash)} melewati batas ${rp(drawerLimit)}. Setor ke brankas lewat Kas laci (F6).`); }).catch(() => undefined);
    } catch (e) {
      setMsg({ t: (e as Error).message, ok: false });
      // Shift ternyata sudah tidak terbuka di server → muat ulang supaya dialog Buka shift muncul.
      if (/shift/i.test((e as Error).message)) { setOv(null); void loadShift(); }
    }
  };
  const finishReceipt = () => { setDone(null); setOv(null); scanRef.current?.focus(); if (!offline) void api<CatProd[]>(`/sales/catalog?branchId=${branchId}&q=`).then(setProds).catch(() => undefined); };

  // Kunci keranjang saat checkout: jendela bayar ditutup otomatis setelah batas waktu (Global Settings).
  useEffect(() => {
    if (ov !== 'pay' || !cartLock) return;
    const min = Math.max(1, Number(cfg.cart_lock_timeout ?? 30) || 30);
    const t = setTimeout(() => { setOv(null); flash(`Kunci keranjang dilepas setelah ${min} menit tanpa diselesaikan`); }, min * 60_000);
    return () => clearTimeout(t);
  }, [ov, cartLock, cfg.cart_lock_timeout]); // eslint-disable-line react-hooks/exhaustive-deps

  const useGateway = qmode.gateway && !qStatic && !offline;
  const qrisAmount = method === 'QRIS' ? total : 0;
  useEffect(() => {
    if (ov !== 'pay' || method !== 'QRIS' || !useGateway || !qrisAmount) return;
    if (qr && qr.amount === qrisAmount && qr.status === 'PENDING') return;
    if (qr && qr.status === 'PAID' && qr.amount === qrisAmount) return;
    if (qr?.status === 'PENDING') void api(`/sales/qris/${qr.ref}/cancel`, { method: 'POST' }).catch(() => undefined);
    setQErr(''); setQrOk(false); setQr(null);
    api<{ ref: string; qr: string | null; expiresAt: string }>('/sales/qris', { method: 'POST', json: { branchId, amount: qrisAmount } })
      .then((r) => { setQr({ ...r, amount: qrisAmount, status: 'PENDING' }); chan.current?.postMessage({ type: 'qris', img: r.qr, total: qrisAmount }); })
      .catch((e: Error) => setQErr(e.message));
  }, [ov, method, useGateway, qrisAmount, qNonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ov === 'pay' && method === 'QRIS' && !useGateway && qmode.staticQr) chan.current?.postMessage({ type: 'qris', img: qmode.staticQr, total }); else if (ov === 'pay' && method !== 'QRIS') chan.current?.postMessage({ type: 'qris', img: null }); }, [ov, method, useGateway, qmode.staticQr, total]);
  // Cek status tiap 3 detik; lunas → otomatis tandai dan selesaikan.
  useEffect(() => {
    if (!qr || qr.status !== 'PENDING' || ov !== 'pay') return;
    const t = setInterval(() => { void api<{ status: string }>(`/sales/qris/${qr.ref}`).then((r) => { if (r.status !== 'PENDING') { setQr((x) => (x ? { ...x, status: r.status } : x)); if (r.status === 'PAID') setQrOk(true); } }).catch(() => undefined); }, 3000);
    return () => clearInterval(t);
  }, [qr, ov]);
  useEffect(() => { if (qrOk && qr?.status === 'PAID' && ov === 'pay' && method === 'QRIS') void submit(); }, [qrOk]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ov !== 'pay') { if (qr?.status === 'PENDING') void api(`/sales/qris/${qr.ref}/cancel`, { method: 'POST' }).catch(() => undefined); setQr(null); setQStatic(false); chan.current?.postMessage({ type: 'qris', img: null }); } }, [ov]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Pintasan keyboard (sama dengan preview) ----
  const keyRef = useRef<(k: string) => boolean>(() => false);
  keyRef.current = (k) => {
    if (shift === null || shift === undefined) return false;
    if (k === 'Escape') { if (ov === 'receipt') finishReceipt(); else if (ov) setOv(null); else return false; return true; }
    if (k === 'Enter' && ov === 'receipt') { finishReceipt(); return true; }
    if (k === 'Enter' && ov === 'pay' && canPay) { void submit(); return true; }
    if (ov && k !== 'F2') return false;
    if (k === 'F2') { scanRef.current?.focus(); return true; }
    if (k === 'F3') { setOv('held'); return true; }
    if (k === 'F4') { custRef.current?.focus(); return true; }
    if (k === 'F6') { setMsg({ t: '', ok: false }); setOv('kas'); return true; }
    if (k === 'F7') { void showX('xrep'); return true; }
    if (k === 'F8') { openPay(); return true; }
    if (k === 'F9') { void holdCart(); return true; }
    if (k === 'F10') { void startClose(); return true; }
    return false;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (/^F(2|3|4|6|7|8|9|10)$|^Escape$|^Enter$/.test(e.key) && keyRef.current(e.key)) e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const cats = useMemo(() => Array.from(new Set(prods.map((p) => p.subCategory?.name).filter((x): x is string => !!x))), [prods]);
  const shown = prods.filter((p) => !kat || p.subCategory?.name === kat);
  const expected = xr?.expectedCash ?? 0;
  const counted = denomTotal(denClose);
  const diff = counted - expected;

  if (shift === undefined) return <div className="kasir" style={{ alignItems: 'center', justifyContent: 'center' }}><span className="muted">Memuat kasir…</span></div>;

  // ---- Buka shift (dialog di atas layar kasir, seperti preview) ----
  if (shift === null) {
    return (
      <div className="kasir">
        <Modal title="Buka shift" width={620}
          footer={<>{me.role !== 'KASIR' ? <Link className="btn" href="/dashboard" style={{ marginRight: 'auto', textDecoration: 'none' }}>Ke back office</Link> : <button className="btn" style={{ marginRight: 'auto' }} onClick={logout}>Keluar</button>}{pinKasir && <Link className="btn" href="/pin" style={{ textDecoration: 'none' }}>PIN Saya</Link>}<button className="btn btn-blue" onClick={openShift}>Buka shift</button></>}>
          <p className="muted" style={{ margin: 0 }}>{branch?.name.replace('2M Sembako - ', '')} · Terminal {terminal} · {me.name}. Hitung uang di laci per pecahan sebelum mulai jualan.</p>
          {lastLeft != null && lastLeft > 0 && <div className="preview-box"><div className="row"><span>Serah terima dari shift sebelumnya</span><b>{rp(lastLeft)}</b></div><span className="hint">Kalau hitunganmu beda, selisih serah terima tercatat.</span></div>}
          <div className="grid2">
            {me.branches.length > 1 && <div className="fld"><label className="lbl" htmlFor="kcab">Cabang</label><select id="kcab" className="inp" value={branchId} onChange={(e) => { setMsg({ t: '', ok: false }); setShift(undefined); setBid(e.target.value); try { localStorage.setItem('kasir:branch', e.target.value); } catch { /* abaikan */ } }}>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select></div>}
            <div className="fld"><label className="lbl" htmlFor="term">Terminal</label><input id="term" className="inp" value={terminal} onChange={(e) => setTerminal(e.target.value)} /></div>
          </div>
          <Denoms value={denOpen} onChange={setDenOpen} />
          {msg.t && <span className="err">{msg.t}</span>}
        </Modal>
      </div>
    );
  }

  return (
    <div className="kasir">
      <header className="khead">
        <div className="row" style={{ gap: 10 }}><Image src="/logo-2m.png" width={32} height={32} style={{ borderRadius: 6 }} alt="Logo 2M Sembako" />{me.branches.length > 1
          ? <select className="sel" aria-label="Cabang kasir" value={branchId} style={{ fontWeight: 700, height: 36 }} onChange={(e) => { if (cart.length && !window.confirm('Keranjang akan dikosongkan karena pindah cabang. Lanjut?')) return; setCart([]); setCust(null); setShift(undefined); setBid(e.target.value); try { localStorage.setItem('kasir:branch', e.target.value); } catch { /* abaikan */ } }}>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select>
          : <b style={{ fontSize: 15 }}>{branch?.name.replace('2M Sembako - ', '') ?? 'Cabang'}</b>}</div>
        <span className="muted" style={{ fontSize: 13 }}>Terminal {terminal} · {me.name}</span>
        <button className="shiftchip" onClick={() => setOv('menu')}><IconClock />Shift buka{shift.openedAt ? ` ${hhmm(shift.openedAt)}` : ''}</button>
        {drawerOver && <button className="pill st-red" style={{ border: 0, cursor: 'pointer' }} onClick={() => { setMsg({ t: '', ok: false }); setKas({ ...kas, type: 'SETOR' }); setOv('kas'); setDrawerOver(false); }} title="Uang di laci melewati batas">Laci penuh · setor</button>}
        <div style={{ flex: 1 }} />
        {queue > 0 && <button className="shiftchip off" onClick={() => void syncNow()} title="Sinkron sekarang">{queue} antrean · sinkron</button>}
        <button className={`online ${offline ? 'off' : ''}`} onClick={() => setForceOffline((v) => !v)} title="Klik untuk pindah mode Online / Offline"><i />{offline ? `Offline · ${queue} antrean` : 'Online'}</button>
        <Link className="iconbtn" href="/layar-pelanggan" target="_blank" aria-label="Buka tampilan pelanggan" title="Tampilan pelanggan"><IconMonitor /></Link>
        {pinKasir && <Link className="iconbtn" href="/pin" aria-label="PIN Saya" title="PIN Saya (panel staf kiosk)"><IconKey /></Link>}
        {me.role === 'KASIR'
          ? <button className="iconbtn" onClick={logout} aria-label="Keluar" title="Keluar"><IconLogout /></button>
          : <Link className="btn" href="/dashboard" style={{ height: 34, textDecoration: 'none' }}>Ke back office</Link>}
      </header>
      {offline && <p role="status" className="warnbox" style={{ borderRadius: 0, textAlign: 'center' }}>Mode offline: hanya Tunai, pelanggan umum, harga retail. Transaksi tersimpan di perangkat dan dikirim otomatis saat online.</p>}
      {syncMsg && <p role="status" className="banner" style={{ borderRadius: 0, justifyContent: 'center', background: 'var(--success-50)', color: 'var(--success)' }}>{syncMsg} <button className="linkbtn" onClick={() => setSyncMsg('')}>tutup</button></p>}

      <div className="kbody">
        <section className="kleft" aria-label="Produk">
          <div style={{ position: 'relative' }}>
            <label className="sr" htmlFor="scan">Scan barcode atau cari produk</label>
            <span style={{ position: 'absolute', left: 14, top: 13, color: 'var(--muted)' }}><IconScan /></span>
            <input className="scan" id="scan" ref={scanRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onScan} autoComplete="off" placeholder="Scan barcode → langsung masuk keranjang · atau ketik nama produk (F2)" />
          </div>
          <div className="row" style={{ gap: 8 }} role="group" aria-label="Kategori">
            {['', ...cats].map((c) => <button key={c || 'all'} className="chip" aria-pressed={kat === c} onClick={() => setKat(c)}>{c || 'Semua'}</button>)}
          </div>
          <div className="pgrid">
            {shown.map((p) => {
              const u = p.units.find((x) => x.unitName === p.baseUnit) ?? p.units[0];
              return (
                <button key={p.id} className="pcard" onClick={() => add(p)} disabled={p.available <= 0}>
                  <ProdImg src={p.img} name={p.name} h={92} i={p.name.length} />
                  <b>{p.name}</b><span className="muted" style={{ fontSize: 12 }}>{p.code}</span>
                  <span className="pp">{u ? rp(unitPrice(u, tier, 1)) : '-'} <small>/ {p.baseUnit.toLowerCase()}</small></span>
                  <span className={`ps ${p.available <= 0 ? 'out' : p.available < 10 ? 'low' : ''}`}>{p.available <= 0 ? 'Habis' : `Stok ${p.available.toLocaleString('id-ID')}`}</span>
                </button>
              );
            })}
            {shown.length === 0 && <p className="muted">Tidak ada produk.</p>}
          </div>
        </section>

        <aside className="kright" aria-label="Keranjang">
          <label className="chk"><input type="checkbox" disabled={offline} checked={toCab} onChange={(e) => { setToCab(e.target.checked); if (!e.target.checked) setCust(null); }} /><span>Jual ke cabang rekan</span></label>
          {toCab
            ? <select className="sel" aria-label="Cabang tujuan" style={{ height: 42, fontWeight: 600 }} onChange={(e) => void pickCab(e.target.value)}><option value="">Pilih cabang…</option>{cabs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            : (
              <div className="row" style={{ flexWrap: 'nowrap', gap: 6, position: 'relative' }}>
                <input className="sel" ref={custRef} value={custQ} onChange={(e) => setCustQ(e.target.value)} disabled={offline} inputMode="tel" aria-label="Cari pelanggan dengan nomor HP" placeholder={offline ? 'Pelanggan tidak tersedia saat offline' : 'Cari pelanggan: nomor HP'} style={{ height: 42, flex: 1, minWidth: 0 }} />
                <button className="iconbtn" onClick={registerCust} disabled={offline} aria-label="Tambah pelanggan atau rekan" title="Pelanggan baru"><IconPlus /></button>
                {custQ.replace(/\D/g, '').length >= 4 && (
                  <ul className="results" style={{ top: 46 }}>
                    {custRes.map((c) => <li key={c.id}><button onClick={() => { setCust(c); setCustQ(''); }}>{c.name} · {c.phone} · {c.category}</button></li>)}
                    {custRes.length === 0 && <li><button onClick={registerCust} style={{ color: 'var(--brand)', fontWeight: 600 }}>Tidak ditemukan. Daftarkan pelanggan baru</button></li>}
                  </ul>
                )}
              </div>
            )}
          {cust && !toCab && <div className="row between" style={{ fontSize: 13.5 }}><b>{cust.name}</b><button className="linkbtn" style={{ padding: 0 }} onClick={() => { setCust(null); setToCab(false); }}>Lepas</button></div>}
          <div className="row between" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            <span>{fixedPrice ? 'Harga baku · ' : ''}{tier === 'REKAN' ? (toCab ? (addBranch > 0 ? `Modal + ${rp(addBranch)}/unit (jual ke cabang)` : 'Harga Rekan otomatis · tanpa grosir') : 'Harga Rekan · modal + 3%') : tier === 'WARUNG' ? 'Harga Warung/Agen · harga grosir otomatis' : 'Harga Retail · harga grosir otomatis'}</span>
            <button className="linkbtn" style={{ padding: 0 }} onClick={() => setOv('held')}>Ditahan ({held.length}) · F3</button>
          </div>
          <div className="cart" aria-live="polite">
            {cart.length === 0 && <div className="empty"><IconScan /><span>Scan barcode atau pilih produk.</span></div>}
            {cart.map((l, i) => (
              <div className="cline" key={`${l.p.id}-${l.unitName}`}>
                <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <ProdImg src={l.p.img} name={l.p.name} size={44} radius={8} i={l.p.name.length} />
                  <div style={{ minWidth: 0, flex: 1, marginLeft: 10 }}><b>{l.p.name}</b><br />{fixedPrice || (toCab && addBranch > 0)
                    ? <span className="hint">{rp(priceOf(l))} / {l.unitName}</span>
                    : <span className="hint row" style={{ gap: 4, flexWrap: 'nowrap' }}>Rp<input className="cellinp" inputMode="numeric" aria-label={`Harga ${l.p.name}`} title="Ubah harga" value={priceOf(l).toLocaleString('id-ID')} onChange={(e) => setLine(i, { override: num(e.target.value) })} style={{ width: 90, height: 26 }} /> / {l.unitName}{l.override !== undefined && <button className="linkbtn" style={{ padding: 0 }} onClick={() => setLine(i, { override: undefined })}>reset</button>}</span>}
                    {l.override !== undefined && !fixedPrice && l.override < costOf(l) && <span className="hint minus" style={{ display: 'block' }}>Di bawah modal {rp(costOf(l))} · tetap bisa dijual</span>}</div>
                  <button className="ibtn danger" onClick={() => setLine(i, { qty: 0 })} aria-label={`Hapus ${l.p.name}`} title="Hapus"><IconTrash /></button>
                </div>
                <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                  <select className="sel" aria-label="Satuan" style={{ height: 34, padding: '0 8px' }} value={l.unitName} onChange={(e) => setLine(i, { unitName: e.target.value })}>{l.p.units.map((u) => <option key={u.unitName}>{u.unitName}</option>)}</select>
                  <div className="qty">
                    <button aria-label="Kurangi" onClick={() => setLine(i, { qty: l.qty - 1 })}><IconMinus /></button>
                    <input aria-label="Jumlah" inputMode="numeric" value={l.qty} onChange={(e) => setLine(i, { qty: num(e.target.value) })} />
                    <button aria-label="Tambah" onClick={() => setLine(i, { qty: l.qty + 1 })}><IconPlus /></button>
                  </div>
                  <b style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>{rp(l.qty * priceOf(l))}</b>
                </div>
              </div>
            ))}
          </div>
          {msg.t && !ov && <p role="alert" className="alert">{msg.t}</p>}
          <div className="sum">
            <div className="row between" style={{ fontSize: 13.5, color: 'var(--ink-2)' }}><span>Subtotal · {items} item</span><span>{rp(subtotal)}</span></div>
            {canDiscount && <div className="row between" style={{ fontSize: 13.5, color: 'var(--ink-2)' }}><label htmlFor="kdisc">Diskon nota</label><span className="row" style={{ gap: 4 }}>−Rp<input id="kdisc" className="cellinp" inputMode="numeric" value={disc ? num(disc).toLocaleString('id-ID') : ''} placeholder="0" onChange={(e) => setDisc(e.target.value)} style={{ width: 100, height: 28, textAlign: 'right' }} /></span></div>}
            <div className="row between" style={{ fontSize: 13.5, color: 'var(--ink-2)' }}><span>Pembulatan</span><span>{total - (subtotal - discount) ? `+${rp(total - (subtotal - discount))}` : 'Rp0'}</span></div>
            <div className="row between" style={{ alignItems: 'baseline', paddingTop: 8 }}><span style={{ color: 'var(--ink-2)' }}>Total</span><span style={{ fontSize: 30, fontWeight: 800, color: 'var(--brand)', fontVariantNumeric: 'tabular-nums' }}>{rp(total)}</span></div>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <button className="btn" onClick={() => void holdCart()} disabled={cart.length === 0} aria-label="Tahan transaksi (F9)" title="Tahan (F9)" style={{ height: 50, width: 52, justifyContent: 'center' }}><IconPause /></button>
              <button className="btn btn-red" onClick={openPay} disabled={cart.length === 0} style={{ height: 50, flex: 1, justifyContent: 'center', fontSize: 16 }}>Bayar · F8</button>
            </div>
          </div>
        </aside>
      </div>
      <footer className="kfoot">{SHORTCUTS.map(([k, l]) => <span key={k}><kbd>{k}</kbd> {l}</span>)}</footer>
      {toast && <div role="status" className="toast">{toast}</div>}

      {printId && <InvoiceDialog saleId={printId} onClose={() => setPrintId('')} />}

      {ov === 'menu' && (
        <Modal title="Shift" onClose={() => setOv(null)} footer={<Btn variant="ghost" onClick={() => setOv(null)}>Tutup</Btn>}>
          <div className="menugrid">
            {([['Kas laci', 'Masuk, keluar, setor · F6', () => { setMsg({ t: '', ok: false }); setOv('kas'); }], ['Laporan X', 'Ringkasan tengah shift · F7', () => void showX('xrep')], ['Ditahan', `${held.length} transaksi · F3`, () => setOv('held')], ['Tutup shift', 'Hitung kas · F10', () => void startClose()]] as [string, string, () => void][]).map(([t, s, fn]) => (
              <button key={t} onClick={fn}><IconClock /><b>{t}</b><span>{s}</span></button>
            ))}
          </div>
        </Modal>
      )}

      {nc && (
        <Modal title="Pelanggan baru" width={560} onClose={() => setNc(null)} footer={<><Btn variant="ghost" style={{ marginRight: 'auto' }} onClick={() => setNc(null)}>Batal</Btn>{nc.err && <span className="err">{nc.err}</span>}<Btn variant="primary" onClick={() => void saveCust()}>Simpan pelanggan</Btn></>}>
          <div style={{ display: 'grid', gap: 18, paddingTop: 8 }}>
            <label className="ffld"><span>Nama Pelanggan *</span><input autoFocus value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value, err: '' })} placeholder="Nama lengkap" onKeyDown={(e) => e.key === 'Enter' && void saveCust()} /></label>
            <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 12 }}>
              <label className="ffld"><span>Negara</span><select value={nc.cc} onChange={(e) => setNc({ ...nc, cc: e.target.value })}><option value="62">ID +62 Indonesia</option><option value="60">MY +60 Malaysia</option><option value="65">SG +65 Singapura</option></select></label>
              <div><label className="ffld"><span>Nomor Telepon / WA *</span><input inputMode="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value.replace(/[^\d]/g, ''), err: '' })} placeholder={`+${nc.cc} 812xxxxxxx`} onKeyDown={(e) => e.key === 'Enter' && void saveCust()} /></label><small className="muted" style={{ display: 'block', marginTop: 4 }}>Masukkan nomor tanpa kode negara</small></div>
            </div>
            <label className="ffld"><span>Alamat</span><textarea rows={3} value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 12, padding: '12px', font: 'inherit', resize: 'vertical', background: 'var(--surface)', color: 'var(--ink)' }} /></label>
            <label className="ffld"><span>Catatan (Opsional)</span><textarea rows={2} value={nc.note} onChange={(e) => setNc({ ...nc, note: e.target.value })} style={{ width: '100%', border: '1px solid var(--line)', borderRadius: 12, padding: '12px', font: 'inherit', resize: 'vertical', background: 'var(--surface)', color: 'var(--ink)' }} /></label>
          </div>
        </Modal>
      )}
      {ov === 'pay' && (
        <Modal title="Pembayaran" width={620} onClose={() => setOv(null)} footer={<><Btn variant="ghost" style={{ marginRight: 'auto' }} onClick={() => setOv(null)}>Kembali ke keranjang</Btn><Btn variant="red" style={{ minWidth: 180 }} onClick={submit} disabled={!canPay}>Selesai · Enter</Btn></>}>
          <div className="paytotal"><span>Total bayar</span><b>{rp(total)}</b></div>
          <details className="preview-box" open={!qtyLock || !rmLock}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Rincian belanja · {items} item{cartLock ? ' · terkunci' : ''}</summary>
            {cart.map((l, i) => (
              <div className="row between" key={`${l.p.id}-${l.unitName}`} style={{ flexWrap: 'nowrap', gap: 8, paddingTop: 6 }}>
                <ProdImg src={l.p.img} name={l.p.name} size={36} radius={8} i={l.p.name.length} />
                <span style={{ minWidth: 0, flex: 1 }}>{l.p.name} <span className="hint">{rp(priceOf(l))}/{l.unitName}</span></span>
                <div className="qty" style={{ flexShrink: 0 }}>
                  <button aria-label="Kurangi" disabled={qtyLock} onClick={() => setLine(i, { qty: l.qty - 1 })}><IconMinus /></button>
                  <input aria-label="Jumlah" inputMode="numeric" value={l.qty} disabled={qtyLock} onChange={(e) => setLine(i, { qty: num(e.target.value) })} />
                  <button aria-label="Tambah" disabled={qtyLock} onClick={() => setLine(i, { qty: l.qty + 1 })}><IconPlus /></button>
                </div>
                <b style={{ width: 90, textAlign: 'right' }}>{rp(l.qty * priceOf(l))}</b>
                <button className="ibtn danger" disabled={rmLock} onClick={() => setLine(i, { qty: 0 })} aria-label={`Hapus ${l.p.name}`} title={rmLock ? 'Hapus item dikunci saat pembayaran' : 'Hapus'}><IconTrash /></button>
              </div>
            ))}
            {!scanLock && <input className="inp" style={{ marginTop: 8, height: 38 }} placeholder="Scan barcode untuk menambah barang" value={payScan} onChange={(e) => setPayScan(e.target.value)}
              onKeyDown={(e) => { if (e.key !== 'Enter' || !payScan.trim()) return; e.stopPropagation(); e.preventDefault(); const v = payScan.trim(); const p = prods.find((x) => x.barcode === v || x.code === v); if (p) { add(p); setPayScan(''); } else flash(`Barcode/produk "${v}" tidak ditemukan`); }} />}
            {canDiscount && !discLock && <div className="row between" style={{ paddingTop: 8 }}><label htmlFor="pdisc">Diskon nota</label><span className="row" style={{ gap: 4 }}>−Rp<input id="pdisc" className="cellinp" inputMode="numeric" value={disc ? num(disc).toLocaleString('id-ID') : ''} placeholder="0" onChange={(e) => setDisc(e.target.value)} style={{ width: 110, height: 30, textAlign: 'right' }} /></span></div>}
            {canDiscount && discLock && discount > 0 && <div className="row between" style={{ paddingTop: 8 }}><span>Diskon nota</span><b>−{rp(discount)}</b></div>}
          </details>
          {belowCost && <p className="warnbox" style={{ margin: 0 }}>Ada barang dijual di bawah modal. Transaksi tetap bisa diselesaikan; selisihnya mengurangi laba.</p>}
          <div role="group" aria-label="Metode pembayaran" className="segs" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
            {(Object.keys(METHOD_LABEL) as Method[]).map((m) => <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)} disabled={(offline && m !== 'TUNAI') || (m === 'PIUTANG' && !cust)}>{METHOD_LABEL[m]}</button>)}
          </div>
          {method === 'TUNAI' && (<>
            <label className="fld lbl">Uang diterima<input autoFocus inputMode="numeric" value={cash ? num(cash).toLocaleString('id-ID') : ''} onChange={(e) => setCash(e.target.value)} className="inp" style={{ height: 52, fontSize: 22, fontWeight: 800 }} /></label>
            <div className="row" style={{ gap: 8 }}>{[total, ...[10000, 20000, 50000, 100000].map((x) => Math.ceil(total / x) * x)].filter((v, i, a) => a.indexOf(v) === i).slice(0, 5).map((v, i) => <button key={v} onClick={() => setCash(String(v))} className="chip">{i === 0 ? 'Uang pas' : rp(v)}</button>)}</div>
            <div className="paytotal" style={{ background: 'var(--success-50)', color: 'var(--success)' }}><span>Kembalian</span><b>{rp(Math.max(0, received - total))}</b></div>
          </>)}
          {method === 'QRIS' && (useGateway ? (
            <div className="preview-box" style={{ alignItems: 'center', textAlign: 'center' }}>
              <b>QRIS · {rp(total)} <span className="hint">via {qmode.provider === 'xendit' ? 'Xendit' : 'Midtrans'}</span></b>
              {qErr ? <><p className="alert" style={{ margin: 0 }}>{qErr}</p><button className="btn btn-sm" onClick={() => { setQr(null); setQErr(''); setQNonce((n) => n + 1); }}>Coba lagi</button></>
                : !qr ? <p className="muted" style={{ margin: 0 }}>Membuat kode QR…</p>
                : <>
                  {qr.qr && <img src={qr.qr} alt="Kode QRIS" style={{ width: 220, height: 220, background: '#fff', padding: 8, borderRadius: 12, alignSelf: 'center' }} />}
                  {qr.status === 'PAID' ? <Pill2>Lunas · menyimpan transaksi…</Pill2>
                    : qr.status === 'PENDING' ? <span className="hint">Minta pembeli scan (juga tampil di layar pelanggan). Status lunas terdeteksi otomatis · berlaku sampai {new Date(qr.expiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                    : <><span className="minus">QR {qr.status === 'EXPIRED' ? 'kedaluwarsa' : 'gagal'}.</span><button className="btn btn-sm" onClick={() => { setQr(null); setQNonce((n) => n + 1); }}>Buat QR baru</button></>}
                </>}
              <button className="linkbtn" style={{ padding: 0 }} onClick={() => { setQStatic(true); setQrOk(false); }}>Gateway bermasalah? Pakai QRIS statis toko</button>
            </div>
          ) : (
            <div className="preview-box" style={{ alignItems: 'center', textAlign: 'center' }}>
              <b>QRIS statis toko · {rp(total)}</b>
              {qmode.staticQr ? <img src={qmode.staticQr} alt="QRIS toko" style={{ width: 220, height: 220, objectFit: 'contain', background: '#fff', padding: 8, borderRadius: 12, alignSelf: 'center' }} /> : <span className="hint">Gambar QRIS toko belum diupload (Kiosk › Pengaturan Kiosk & Pembayaran). Pakai QRIS yang tertempel di meja kasir.</span>}
              <p className="hint" style={{ margin: 0 }}>Pembeli scan lalu ketik nominal {rp(total)}. Pastikan dana masuk sebelum menyelesaikan.</p>
              {qrOk ? <Pill2>Lunas</Pill2> : <Btn variant="ghost" size="sm" style={{ alignSelf: 'center' }} onClick={() => setQrOk(true)}>Pembayaran sudah diterima</Btn>}
              {qmode.gateway && qStatic && <button className="linkbtn" style={{ padding: 0 }} onClick={() => { setQStatic(false); setQrOk(false); }}>Kembali pakai QR otomatis</button>}
            </div>
          ))}
          {method === 'TRANSFER' && <p className="warnbox">Pastikan dana sudah masuk ke rekening toko sebelum menyelesaikan.</p>}
          {method === 'PIUTANG' && <p className="preview-box">Seluruh total dicatat sebagai piutang atas nama <b>{cust?.name}</b>. Limit kredit dan jatuh tempo dicek saat disimpan.</p>}
          {method === 'CAMPURAN' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {mix.map((x, i) => (
                <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
                  <select aria-label={`Metode ${i + 1}`} value={x.m} onChange={(e) => setMix(mix.map((y, j) => (j === i ? { ...y, m: e.target.value as typeof x.m } : y)))} className="sel">{(['TUNAI', 'QRIS', 'TRANSFER', 'PIUTANG'] as const).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select>
                  <input aria-label={`Jumlah ${i + 1}`} inputMode="numeric" value={x.amt ? num(x.amt).toLocaleString('id-ID') : ''} onChange={(e) => setMix(mix.map((y, j) => (j === i ? { ...y, amt: e.target.value } : y)))} className="cellinp" style={{ flex: 1, height: 38 }} />
                </div>
              ))}
              {mix.length < 4 && <Btn variant="ghost" size="sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMix([...mix, { m: 'TUNAI', amt: '' }])}><IconPlus />Tambah metode</Btn>}
              <div className="row between"><span>Sisa yang belum dibayar</span><b>{rp(Math.max(0, total - mixSum))}</b></div>
            </div>
          )}
          {msg.t && <p role="alert" className="err">{msg.t}</p>}
        </Modal>
      )}

      {ov === 'receipt' && done && (
        <Modal title="Transaksi selesai" footer={<>
          {done.id && <Btn variant="ghost" onClick={() => setPrintId(done.id)}><IconPrint />Cetak invoice</Btn>}
          {done.id && done.custPhone && <Btn variant="ghost" onClick={() => window.open(`https://wa.me/62${done.custPhone!.replace(/^0/, '')}?text=${encodeURIComponent(`Terima kasih sudah belanja di 2M Sembako. Invoice ${done.invoiceNo}, total ${rp(done.total)}.`)}`, '_blank')}>Kirim WhatsApp</Btn>}
          <Btn style={{ marginLeft: 'auto' }} onClick={finishReceipt}>Transaksi baru · Enter</Btn></>}>
          {done.change > 0 && <div className="paytotal" style={{ background: 'var(--success-50)', color: 'var(--success)' }}><span>Kembalian</span><b>{rp(done.change)}</b></div>}
          <div className="receipt" style={{ textAlign: 'center' }}><span className="hint">{done.invoiceNo}</span><div style={{ fontSize: 28, fontWeight: 800, color: 'var(--brand)' }}>{rp(done.total)}</div></div>
        </Modal>
      )}

      {ov === 'held' && (
        <Modal title={`Transaksi ditahan (${held.length})`} width={720} onClose={() => setOv(null)} footer={<Btn variant="ghost" onClick={() => setOv(null)}>Tutup</Btn>}>
          {held.length === 0 ? <p className="muted">Tidak ada transaksi yang ditahan.</p> : (
            <div className="panel" style={{ padding: 0 }}><div className="scroll">
              <table className="tbl" style={{ minWidth: 0 }}>
                <thead><tr>{['Waktu', 'Pelanggan', 'Barang', 'Aksi'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>{held.map((h) => (
                  <tr key={h.id}>
                    <td>{hhmm(h.at)}</td>
                    <td>{h.cust?.name ?? 'Umum'}</td>
                    <td style={{ fontSize: 12.5 }}>{h.cart.map((l) => `${l.p.name} ×${l.qty}`).join(', ')}</td>
                    <td className="act"><Btn size="sm" onClick={() => void resumeHeld(h)}>Lanjutkan</Btn> <IconBtn label="Hapus" danger onClick={() => void dropHeld(h)}><IconTrash /></IconBtn></td>
                  </tr>
                ))}</tbody>
              </table>
            </div></div>
          )}
        </Modal>
      )}

      {ov === 'kas' && (
        <Modal title="Kas laci" onClose={() => setOv(null)} footer={<><Btn variant="ghost" style={{ marginRight: 'auto' }} onClick={() => setOv(null)}>Tutup</Btn><Btn onClick={saveKas}>Simpan</Btn></>}>
          <div role="group" aria-label="Jenis" className="segs" style={{ alignSelf: 'flex-start' }}>
            {([['MASUK', 'Kas masuk'], ['KELUAR', 'Kas keluar'], ['SETOR', 'Setor brankas']] as const).map(([k, l]) => <button key={k} aria-pressed={kas.type === k} onClick={() => setKas({ ...kas, type: k })}>{l}</button>)}
          </div>
          <div className="grid2">
            <label className="fld lbl">Jumlah *<input inputMode="numeric" value={kas.amount ? num(kas.amount).toLocaleString('id-ID') : ''} onChange={(e) => setKas({ ...kas, amount: e.target.value })} className={inp} /></label>
            <label className="fld lbl">Keterangan {kas.type !== 'SETOR' && '*'}<input value={kas.note} onChange={(e) => setKas({ ...kas, note: e.target.value })} placeholder={kas.type === 'KELUAR' ? 'Contoh: beli plastik, bayar parkir' : kas.type === 'MASUK' ? 'Contoh: tambah uang kecil dari brankas' : 'Contoh: setor siang ke brankas'} className={inp} /></label>
          </div>
          {msg.t && <p role="alert" className="err">{msg.t}</p>}
        </Modal>
      )}

      {ov === 'xrep' && xr && (
        <Modal title="Laporan X" onClose={() => setOv(null)} footer={<><Btn variant="ghost" onClick={() => window.print()}><IconPrint />Cetak</Btn><Btn variant="ghost" style={{ marginLeft: 'auto' }} onClick={() => setOv(null)}>Tutup</Btn></>}>
          <div className="receipt">
            <div style={{ textAlign: 'center' }}><b>2M SEMBAKO · {branch?.name.replace('2M Sembako - ', '').toUpperCase()}</b><br />LAPORAN X (TENGAH SHIFT)</div><hr />
            {([['Kas awal', xr.flow.openingCash], ['Penjualan tunai', xr.flow.cashSales], ['Kas masuk', xr.flow.cashIn], ['Kas keluar', -xr.flow.cashOut], ['Setor brankas', -xr.flow.deposit], ['Refund retur tunai', -xr.flow.cashRefunds]] as [string, number][]).map(([l, v]) => <div key={l} className="row between"><span>{l}</span><span>{v < 0 ? '−' : ''}{rp(Math.abs(v))}</span></div>)}
            <hr />
            {me.role === 'KASIR' ? <p className="hint">Kas seharusnya disembunyikan dari kasir sampai hitung tutup shift (blind count).</p> : <div className="row between"><b>Kas seharusnya</b><b>{rp(xr.expectedCash)}</b></div>}
          </div>
        </Modal>
      )}

      {ov === 'close' && xr && (
        <Modal title="Tutup shift" width={620} onClose={() => setOv(null)}
          footer={cart.length > 0 || held.length > 0 ? <Btn variant="ghost" onClick={() => setOv(null)}>Kembali</Btn>
            : step === 1 ? <><Btn variant="ghost" style={{ marginRight: 'auto' }} onClick={() => setOv(null)}>Batal</Btn><Btn onClick={() => setStep(2)}>Lanjut</Btn></>
            : <><Btn variant="ghost" style={{ marginRight: 'auto' }} onClick={() => setStep(1)}>Hitung ulang</Btn><Btn variant="red" onClick={closeShift}>Tutup shift</Btn></>}>
          {cart.length > 0 || held.length > 0 ? (
            <p className="warnbox">Selesaikan dulu: {cart.length > 0 ? 'keranjang masih berisi barang' : ''}{cart.length > 0 && held.length > 0 ? ' dan ' : ''}{held.length > 0 ? `${held.length} transaksi ditahan` : ''}.</p>
          ) : step === 1 ? (<>
            <p className="muted" style={{ margin: 0 }}>Hitung semua uang di laci per pecahan. Kas seharusnya tidak ditampilkan supaya hitungan jujur (blind count).</p>
            <Denoms value={denClose} onChange={setDenClose} />
          </>) : (<>
            <div className="preview-box">
              {me.role !== 'KASIR' && <div className="row between"><span>Kas seharusnya</span><b>{rp(expected)}</b></div>}
              <div className="row between"><span>Kas dihitung</span><b>{rp(counted)}</b></div>
              {me.role !== 'KASIR' && <div className="row between"><span>Selisih</span><b className={diff < 0 ? 'minus' : diff > 0 ? 'plus' : ''} style={{ fontSize: 18 }}>{diff > 0 ? '+' : diff < 0 ? '−' : ''}{rp(Math.abs(diff))}</b></div>}
            </div>
            <label className="fld lbl">Alasan bila ada selisih<input value={reason} onChange={(e) => setReason(e.target.value)} className={inp} /></label>
            <div className="grid2e">
              <label className="fld lbl">Ditinggal di laci (kas awal shift berikut)<input inputMode="numeric" value={left} placeholder={String(counted)} onChange={(e) => setLeft(e.target.value.replace(/\D/g, ''))} className={inp} /></label>
              <div className="preview-box" style={{ justifyContent: 'flex-end' }}><span className="hint">Setor ke brankas</span><b style={{ fontSize: 18 }}>{rp(Math.max(0, counted - Math.min(left === '' ? counted : Number(left), counted)))}</b></div>
            </div>
            <label className="fld lbl">PIN Kepala Cabang (wajib bila selisih di atas toleransi)<input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} className={inp} /></label>
            {msg.t && <p role="alert" className="err">{msg.t}</p>}
          </>)}
        </Modal>
      )}
    </div>
  );
}

function Pill2({ children }: { children: React.ReactNode }) {
  return <span className="pill st-on" style={{ alignSelf: 'flex-start' }}>{children}</span>;
}

export default function KasirPage() {
  return (
    <SessionProvider roles={ALL_ROLES}>
      <KasirShell />
    </SessionProvider>
  );
}

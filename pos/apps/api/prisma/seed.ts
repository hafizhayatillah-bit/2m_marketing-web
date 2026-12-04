/**
 * Seed data awal. Aman dijalankan berulang (upsert).
 * - 9 cabang 2M Sembako (Toko Dummy tidak dimigrasi)
 * - Superadmin pertama dari env SEED_ADMIN_*
 * - Akun contoh Kepala Cabang & Kasir bila SEED_DEMO_USERS=true
 * - Izin aksi dan Global Settings bawaan
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient, Role, BranchType } from '../src/generated/prisma/client';
import { hash } from '@node-rs/argon2';
import { ARGON2_OPTIONS } from '../src/auth/password';
import { DEFAULT_SETTINGS, OBSOLETE_SETTINGS } from '../src/common/default-settings';
import { DEFAULT_ACTION_PERMISSIONS } from '../src/common/default-permissions';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const BRANCHES: { code: string; name: string; type: BranchType; address?: string; phone?: string }[] = [
  { code: '8345001', name: '2M Sembako - Tambun', type: 'RETAIL', address: 'Jl. Kp. Buwek No.Rt.004/020, Sumberjaya, Kec. Tambun Sel., Kabupaten Bekasi, Jawa Barat', phone: '089524288772' },
  { code: '8345002', name: '2M Sembako - Jatibening', type: 'RETAIL', address: 'Jl Paus Raya Blok E No 38 Komplek TNI AL, Jatibening Indah, Kota Bekasi, Jawa Barat 17421', phone: '082121235067' },
  { code: '8345003', name: '2M Sembako - Kecapi', type: 'RETAIL', address: 'Ruko, Jl. Pasar Kecapi, Jatiwarna, Kec. Pd. Melati, Kota Bekasi, Jawa Barat 17415', phone: '089637616561' },
  { code: '8345004', name: '2M Sembako - Villa Nusa Indah', type: 'RETAIL', address: 'Jalan Vila Nusa Indah Raya No.12b, Bojong Kulur', phone: '082129503677' },
  { code: '8345007', name: '2M Sembako - Jatibening Baru', type: 'RETAIL', address: 'Jl. Jati Utama Raya 1, Jatibening Baru, Kec. Pd. Gede, Kota Bekasi, Jawa Barat 17412', phone: '081999906066' },
  { code: '8345008', name: '2M Sembako - Pusat', type: 'RETAIL', phone: '082126387532' },
  { code: '8345009', name: '2M Sembako - Jonggol', type: 'DISTRIBUTOR', address: 'Jl. Tunggulis 9-6, Gandoang, Kec. Cileungsi, Kabupaten Bogor, Jawa Barat 16820', phone: '089524288772' },
  { code: '8345010', name: '2M Sembako - Cileungsi', type: 'RETAIL', address: 'Jl. Tunggulis No.9, Gandoang, Kec. Cileungsi, Kabupaten Bogor, Jawa Barat 16820', phone: '082127310781' },
  { code: '83245001', name: 'Pabrik 2M Sembako - Caman', type: 'PABRIK', address: 'Jl. Caman Raya No.50E, Jatibening, Kec. Pd. Gede, Kota Bekasi, Jawa Barat 17412', phone: '081219193801' },
];

async function upsertUser(opts: {
  username: string; name: string; role: Role; password: string;
  allBranches?: boolean; homeBranchCode?: string; branchCodes?: string[];
}) {
  const existing = await prisma.user.findUnique({ where: { username: opts.username } });
  if (existing) return existing; // jangan timpa password user yang sudah ada
  const home = opts.homeBranchCode
    ? await prisma.branch.findUnique({ where: { code: opts.homeBranchCode } })
    : null;
  const branches = opts.branchCodes?.length
    ? await prisma.branch.findMany({ where: { code: { in: opts.branchCodes } } })
    : [];
  return prisma.user.create({
    data: {
      username: opts.username,
      name: opts.name,
      role: opts.role,
      passwordHash: await hash(opts.password, ARGON2_OPTIONS),
      mustChangePassword: false,
      allBranches: !!opts.allBranches,
      homeBranchId: home?.id,
      branches: { create: branches.map((b) => ({ branchId: b.id })) },
    },
  });
}

async function seedDemoCatalog() {
  if ((await prisma.product.count()) > 0) return;
  for (const [code, name] of [['PCS', 'Pcs'], ['KG', 'Kg'], ['DUS', 'Dus'], ['KRG', 'Karung']] as const) {
    await prisma.unit.upsert({ where: { code }, update: {}, create: { code, name } });
  }
  const cat = await prisma.category.upsert({ where: { name: 'Sembako' }, update: {}, create: { name: 'Sembako', code: '101' } });
  const subs = {
    beras: await prisma.subCategory.upsert({ where: { code: '10101' }, update: {}, create: { code: '10101', name: 'Beras', categoryId: cat.id } }),
    minyak: await prisma.subCategory.upsert({ where: { code: '10102' }, update: {}, create: { code: '10102', name: 'Minyak Goreng', categoryId: cat.id } }),
    mie: await prisma.subCategory.upsert({ where: { code: '10103' }, update: {}, create: { code: '10103', name: 'Mie Instan', categoryId: cat.id } }),
  };
  const demo = [
    { code: '10101KG0001', name: 'Beras Premium 5 Kg', sub: subs.beras.id, base: 'Kg', units: [{ unitName: 'Kg', conversion: 1, costPrice: 12000, priceRetail: 14000, priceWarung: 13500, priceRekan: 12400, grosirMinQty: 25, priceGrosir: 13200 }, { unitName: 'Karung', conversion: 25, costPrice: 300000, priceRetail: 345000, priceWarung: 335000, priceRekan: 309000, grosirMinQty: 0, priceGrosir: 0 }] },
    { code: '10102PCS001', name: 'Minyak Goreng 1 Liter', sub: subs.minyak.id, base: 'Pcs', units: [{ unitName: 'Pcs', conversion: 1, costPrice: 16000, priceRetail: 18500, priceWarung: 18000, priceRekan: 16500, grosirMinQty: 12, priceGrosir: 17500 }, { unitName: 'Dus', conversion: 12, costPrice: 192000, priceRetail: 216000, priceWarung: 210000, priceRekan: 198000, grosirMinQty: 0, priceGrosir: 0 }] },
    { code: '10103PCS001', name: 'Mie Instan Goreng', sub: subs.mie.id, base: 'Pcs', units: [{ unitName: 'Pcs', conversion: 1, costPrice: 2700, priceRetail: 3500, priceWarung: 3300, priceRekan: 2800, grosirMinQty: 40, priceGrosir: 3100 }, { unitName: 'Dus', conversion: 40, costPrice: 108000, priceRetail: 130000, priceWarung: 124000, priceRekan: 112000, grosirMinQty: 0, priceGrosir: 0 }] },
  ];
  const branch = await prisma.branch.findUnique({ where: { code: '8345001' } });
  for (const d of demo) {
    const p = await prisma.product.create({ data: { code: d.code, name: d.name, subCategoryId: d.sub, baseUnit: d.base, units: { create: d.units } } });
    if (branch) {
      await prisma.stockBalance.create({ data: { branchId: branch.id, productId: p.id, onHand: 200 } });
      await prisma.stockMovement.create({ data: { branchId: branch.id, productId: p.id, type: 'PENYESUAIAN', qty: 200, balanceAfter: 200, note: 'Stok awal contoh' } });
    }
  }
  await prisma.supplier.upsert({ where: { name: 'Supplier Contoh' }, update: {}, create: { name: 'Supplier Contoh', code: 'SUP-001', phone: '081200000000' } });
}

async function main() {
  for (const b of BRANCHES) {
    await prisma.branch.upsert({ where: { code: b.code }, update: {}, create: b });
  }

  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 10) {
    throw new Error('SEED_ADMIN_PASSWORD wajib diisi (minimal 10 karakter) di .env');
  }
  await upsertUser({
    username: process.env.SEED_ADMIN_USERNAME ?? 'hadad',
    name: process.env.SEED_ADMIN_NAME ?? 'Hadad Nurihsan',
    role: 'SUPERADMIN',
    password: adminPassword,
    allBranches: true,
    homeBranchCode: '8345004',
  });

  if (process.env.SEED_DEMO_USERS === 'true') {
    await upsertUser({ username: 'kacab.tambun', name: 'Kacab Tambun (contoh)', role: 'KEPALA_CABANG', password: adminPassword, homeBranchCode: '8345001', branchCodes: ['8345001'] });
    await upsertUser({ username: 'kasir.tambun', name: 'Kasir Tambun (contoh)', role: 'KASIR', password: adminPassword, homeBranchCode: '8345001', branchCodes: ['8345001'] });
  }

  // Data contoh supaya kasir bisa langsung dicoba (hanya bila SEED_DEMO_USERS=true).
  if (process.env.SEED_DEMO_USERS === 'true') await seedDemoCatalog();

  for (const p of DEFAULT_ACTION_PERMISSIONS) {
    await prisma.actionPermission.upsert({ where: { key: p.key }, update: {}, create: p });
  }
  for (const s of DEFAULT_SETTINGS) {
    await prisma.setting.upsert({
      where: { key: s.key },
      // nilai yang sudah diatur tidak ditimpa; label, grup, tipe, dan keterangan selalu ikut versi terbaru
      update: { label: s.label, group: s.group, type: s.type, description: s.description },
      create: { ...s, value: s.value as Prisma.InputJsonValue },
    });
  }
  await prisma.setting.deleteMany({ where: { key: { in: OBSOLETE_SETTINGS } } });

  console.log('Seed selesai: %d cabang, izin aksi & pengaturan bawaan siap.', BRANCHES.length);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());

/* Susunan menu dari Manajemen Menu (setting menu_layout): urutan grup, urutan menu dalam grup, dan menu yang disembunyikan.
   Dipakai bersama oleh sidebar dan halaman Manajemen Menu supaya hasilnya selalu sama. */
import type { MenuGroup } from './menu';

export interface Layout { order: string[]; hidden: string[]; child?: Record<string, string[]> }
export const LAYOUT_EVENT = 'menu-layout-changed';

const rankOf = (list: string[] | undefined, k: string) => { const i = (list ?? []).indexOf(k); return i < 0 ? 999 : i; };

/** Urutkan grup + anaknya (urutan asli dipakai untuk yang belum pernah diatur). */
export function applyLayout(menu: MenuGroup[], lay: Layout): MenuGroup[] {
  const base = new Map(menu.map((g, i) => [g.label, i]));
  return [...menu]
    .sort((a, b) => rankOf(lay.order, a.label) - rankOf(lay.order, b.label) || base.get(a.label)! - base.get(b.label)!)
    .map((g) => {
      if (!g.children) return g;
      const ord = lay.child?.[g.label], idx = new Map(g.children.map((c, i) => [c.href, i]));
      return { ...g, children: [...g.children].sort((a, b) => rankOf(ord, a.href) - rankOf(ord, b.href) || idx.get(a.href)! - idx.get(b.href)!) };
    });
}

/** Beri tahu sidebar (tab yang sama) bahwa susunan berubah. */
export function announceLayout(lay: Layout) {
  window.dispatchEvent(new CustomEvent<Layout>(LAYOUT_EVENT, { detail: lay }));
}

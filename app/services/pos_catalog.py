"""Katalog produk dari 2m-sembako-pos untuk website (plan.md WP-11).

Website tidak lagi menyimpan produk sendiri. Daftar produk diambil dari endpoint publik POS
`GET /api/public/products` lewat jalur internal container (127.0.0.1:4000, tidak lewat internet atau Caddy).
FastAPI tidak memakai kredensial POS apa pun.

Aturan:
- Hasil disimpan di memori 5 menit.
- POS tidak bisa dihubungi: pakai cache terakhir (walau sudah kedaluwarsa). Tidak ada cache: daftar kosong + log.
  Website tidak boleh error 500 karena POS mati.
- Setelah gagal, POS baru dicoba lagi 30 detik kemudian, supaya tiap pengunjung tidak menunggu timeout.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
import urllib.request
from typing import Any, Callable, Optional

log = logging.getLogger(__name__)

CACHE_TTL_SECONDS = 5 * 60
RETRY_AFTER_FAILURE_SECONDS = 30
REQUEST_TIMEOUT_SECONDS = 3
DEFAULT_INTERNAL_URL = "http://127.0.0.1:4000/api"
DEFAULT_PUBLIC_URL = "/pos-api"  # alamat API POS yang dilihat browser di 2msembako.id (Caddy)
FALLBACK_CATEGORY = "Lainnya"

Fetcher = Callable[[str, float], Any]


def internal_api_url() -> str:
    """Basis API POS untuk dipanggil dari server. Sengaja tanpa awalan POS_ (env POS_* tidak sampai ke FastAPI)."""
    return (os.getenv("INTERNAL_POS_API_URL") or DEFAULT_INTERNAL_URL).rstrip("/")


def public_api_url() -> str:
    """Basis API POS untuk browser (foto produk). Produksi: /pos-api di domain yang sama. Lokal: http://localhost:4000/api."""
    return (os.getenv("PUBLIC_POS_API_URL") or DEFAULT_PUBLIC_URL).rstrip("/")


def public_image_url(image_url: Any, public_base: Optional[str] = None) -> Optional[str]:
    """Foto POS berbentuk `/api/img/product/<id>?v=...` (relatif ke API POS) diubah ke alamat yang bisa dibuka browser."""
    if not isinstance(image_url, str) or not image_url:
        return None
    if image_url.startswith(("https://", "http://")):
        return image_url
    if image_url.startswith("/api/"):
        return (public_base if public_base is not None else public_api_url()) + image_url[len("/api"):]
    return None  # bentuk lain (mis. data URL) tidak dikirim ke browser


def map_product(item: Any, public_base: Optional[str] = None) -> Optional[dict]:
    """Satu produk POS -> bentuk respons website (`ProductOut`). `id` = kode barang POS. Data rusak dilewati (None)."""
    if not isinstance(item, dict):
        return None
    code = str(item.get("code") or "").strip()
    name = str(item.get("name") or "").strip()
    if not code or not name:
        return None
    description = item.get("description")
    description = description.strip() or None if isinstance(description, str) else None
    category = item.get("category")
    category = category.strip() if isinstance(category, str) and category.strip() else FALLBACK_CATEGORY
    return {
        "id": code,
        "code": code,
        "name": name,
        "description": description,
        "image_url": public_image_url(item.get("image_url"), public_base),
        "category": category,
    }


def map_products(data: Any, public_base: Optional[str] = None) -> list[dict]:
    if not isinstance(data, list):
        raise ValueError("respons POS bukan daftar")
    seen: set[str] = set()
    out: list[dict] = []
    for item in data:
        mapped = map_product(item, public_base)
        if mapped and mapped["code"] not in seen:
            seen.add(mapped["code"])
            out.append(mapped)
    return out


def _http_get_json(url: str, timeout: float) -> Any:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "2m-website"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - URL dari env server, bukan input pengguna
        return json.loads(resp.read().decode("utf-8"))


class PosCatalog:
    """Cache katalog POS di memori proses (satu proses uvicorn, sama seperti app/cache.py)."""

    def __init__(self, fetcher: Optional[Fetcher] = None, clock: Callable[[], float] = time.monotonic):
        self._fetch = fetcher or _http_get_json
        self._clock = clock
        self._lock = threading.Lock()
        self._items: Optional[list[dict]] = None
        self._fresh_until = 0.0
        self._retry_at = 0.0

    def products(self) -> list[dict]:
        now = self._clock()
        if self._items is not None and now < self._fresh_until:
            return self._items
        with self._lock:  # satu permintaan ke POS sekaligus; yang lain menunggu lalu memakai hasilnya
            now = self._clock()
            if self._items is not None and now < self._fresh_until:
                return self._items
            if now < self._retry_at:
                return self._items or []
            url = f"{internal_api_url()}/public/products"
            try:
                items = map_products(self._fetch(url, REQUEST_TIMEOUT_SECONDS))
            except Exception as exc:  # noqa: BLE001 - jaringan, HTTP 4xx/5xx, JSON rusak: website tetap jalan
                self._retry_at = now + RETRY_AFTER_FAILURE_SECONDS
                if self._items is not None:
                    log.warning("Katalog POS tidak bisa diambil (%s); memakai cache terakhir (%d produk).", exc, len(self._items))
                    return self._items
                log.error("Katalog POS tidak bisa diambil (%s) dan belum ada cache; website menampilkan daftar kosong.", exc)
                return []
            self._items = items
            self._fresh_until = now + CACHE_TTL_SECONDS
            self._retry_at = 0.0
            return items

    def by_code(self) -> dict[str, dict]:
        return {p["code"]: p for p in self.products()}

    def clear(self) -> None:
        with self._lock:
            self._items = None
            self._fresh_until = 0.0
            self._retry_at = 0.0


catalog = PosCatalog()

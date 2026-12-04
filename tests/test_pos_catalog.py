"""WP-11: website membaca produk dari 2m-sembako-pos (app/services/pos_catalog.py)."""
import urllib.error

import pytest
from fastapi.testclient import TestClient

from app.routers import featured_products as featured_router
from app.services import pos_catalog
from app.services.pos_catalog import PosCatalog, map_product, map_products, public_image_url

POS_ITEMS = [
    {"code": "2020100001", "name": "Air Mineral 600ml", "description": None, "image_url": None, "category": "Minuman & Susu"},
    {"code": "1010100002", "name": "Minyak Goreng 1L", "description": " Minyak sawit ", "image_url": "/api/img/product/p2?v=2", "category": "Sembako"},
]


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class FakePos:
    """Pengganti HTTP ke POS: mengembalikan data, atau melempar error kalau `down`."""

    def __init__(self, data=None):
        self.data = data if data is not None else POS_ITEMS
        self.down = False
        self.calls = []

    def __call__(self, url, timeout):
        self.calls.append((url, timeout))
        if self.down:
            raise urllib.error.URLError("connection refused")
        return self.data


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.delenv("INTERNAL_POS_API_URL", raising=False)
    monkeypatch.delenv("PUBLIC_POS_API_URL", raising=False)


# ---------- pemetaan ----------

def test_pemetaan_ke_bentuk_respons_website():
    assert map_products(POS_ITEMS) == [
        {"id": "2020100001", "code": "2020100001", "name": "Air Mineral 600ml", "description": None, "image_url": None, "category": "Minuman & Susu"},
        {"id": "1010100002", "code": "1010100002", "name": "Minyak Goreng 1L", "description": "Minyak sawit", "image_url": "/pos-api/img/product/p2?v=2", "category": "Sembako"},
    ]


def test_foto_mengikuti_alamat_publik_pos(monkeypatch):
    assert public_image_url("/api/img/product/x?v=1") == "/pos-api/img/product/x?v=1"
    monkeypatch.setenv("PUBLIC_POS_API_URL", "http://localhost:4000/api/")
    assert public_image_url("/api/img/product/x?v=1") == "http://localhost:4000/api/img/product/x?v=1"
    assert public_image_url("https://cdn.example/a.png") == "https://cdn.example/a.png"
    for bukan_url in (None, "", "data:image/png;base64,AAAA", 123):
        assert public_image_url(bukan_url) is None


def test_data_rusak_dilewati_dan_kategori_cadangan():
    data = [
        {"code": "A1", "name": "Barang", "category": "  "},
        {"code": "", "name": "Tanpa kode"},
        {"code": "B1", "name": ""},
        "bukan objek",
        {"code": "A1", "name": "Duplikat kode"},
    ]
    hasil = map_products(data)
    assert [p["code"] for p in hasil] == ["A1"]
    assert hasil[0]["category"] == "Lainnya"
    assert hasil[0]["description"] is None and hasil[0]["image_url"] is None
    assert map_product({"code": 5, "name": "Angka"})["id"] == "5"


def test_kolom_internal_pos_tidak_diteruskan():
    item = dict(POS_ITEMS[1], costPrice=15000, stock=12, units=[{"priceRetail": 18000}])
    assert set(map_product(item)) == {"id", "code", "name", "description", "image_url", "category"}


def test_respons_bukan_daftar_dianggap_gagal():
    with pytest.raises(ValueError):
        map_products({"message": "error"})


# ---------- cache & fallback ----------

def test_cache_lima_menit():
    pos, clock = FakePos(), Clock()
    c = PosCatalog(fetcher=pos, clock=clock)
    assert len(c.products()) == 2
    clock.now += 299
    c.products()
    assert len(pos.calls) == 1
    clock.now += 2  # lewat 5 menit -> ambil ulang
    c.products()
    assert len(pos.calls) == 2
    assert pos.calls[0][0] == "http://127.0.0.1:4000/api/public/products"


def test_url_internal_dari_env(monkeypatch):
    monkeypatch.setenv("INTERNAL_POS_API_URL", "http://localhost:4000/api/")
    pos = FakePos()
    PosCatalog(fetcher=pos, clock=Clock()).products()
    assert pos.calls[0][0] == "http://localhost:4000/api/public/products"


def test_pos_mati_pakai_cache_terakhir(caplog):
    pos, clock = FakePos(), Clock()
    c = PosCatalog(fetcher=pos, clock=clock)
    pertama = c.products()
    pos.down = True
    clock.now += 600
    assert c.products() == pertama
    assert "cache terakhir" in caplog.text
    # selama 30 detik POS tidak dicoba lagi (pengunjung tidak menunggu timeout)
    clock.now += 10
    assert c.products() == pertama
    assert len(pos.calls) == 2
    # POS hidup lagi -> data baru dipakai
    pos.down = False
    pos.data = POS_ITEMS[:1]
    clock.now += 30
    assert [p["code"] for p in c.products()] == ["2020100001"]


def test_pos_mati_tanpa_cache_daftar_kosong(caplog):
    pos = FakePos()
    pos.down = True
    c = PosCatalog(fetcher=pos, clock=Clock())
    assert c.products() == []
    assert c.by_code() == {}
    assert "belum ada cache" in caplog.text


def test_respons_rusak_tidak_menimpa_cache():
    pos, clock = FakePos(), Clock()
    c = PosCatalog(fetcher=pos, clock=clock)
    c.products()
    pos.data = {"bukan": "daftar"}
    clock.now += 301
    assert len(c.products()) == 2


# ---------- endpoint publik website ----------

@pytest.fixture
def client(monkeypatch):
    from app.main import app

    pos = FakePos()
    monkeypatch.setattr(pos_catalog, "catalog", PosCatalog(fetcher=pos, clock=Clock()))
    for mod in ("app.routers.products", "app.routers.featured_products"):
        monkeypatch.setattr(f"{mod}.catalog", pos_catalog.catalog)
    return TestClient(app), pos


def test_endpoint_produk_dari_pos(client):
    c, _ = client
    r = c.get("/api/v1/public/products")
    assert r.status_code == 200
    assert [p["id"] for p in r.json()] == ["2020100001", "1010100002"]
    r = c.get("/api/v1/public/products", params={"category": "Sembako"})
    assert [p["name"] for p in r.json()] == ["Minyak Goreng 1L"]


def test_endpoint_produk_pos_mati_tetap_200(client):
    c, pos = client
    pos.down = True
    r = c.get("/api/v1/public/products")
    assert r.status_code == 200
    assert r.json() == []


def test_produk_unggulan_digabung_berdasarkan_kode(client, monkeypatch):
    c, pos = client
    rows = [
        {"id": 1, "product_code": "1010100002", "image_url": None, "position": 1},
        {"id": 2, "product_code": "TIDAK-ADA", "image_url": None, "position": 2},
        {"id": 3, "product_code": "2020100001", "image_url": "https://cdn.example/air.png", "position": 3},
    ]
    monkeypatch.setattr(featured_router, "_active_rows", lambda db: rows)
    from app.database import get_db
    from app.main import app

    app.dependency_overrides[get_db] = lambda: None
    try:
        r = c.get("/api/v1/public/featured-products", params={"limit": 48, "offset": 0})
        assert r.status_code == 200
        assert r.json() == {
            "items": [
                {"id": 1, "product_code": "1010100002", "name": "Minyak Goreng 1L", "image_url": "/pos-api/img/product/p2?v=2", "position": 1},
                {"id": 3, "product_code": "2020100001", "name": "Air Mineral 600ml", "image_url": "https://cdn.example/air.png", "position": 3},
            ],
            "total": 2,
        }
        assert c.get("/api/v1/public/featured-products", params={"limit": 1, "offset": 1}).json()["items"][0]["id"] == 3
        pos.down = True  # POS mati tanpa cache: unggulan kosong, bukan error
        featured_router.catalog.clear()
        r = c.get("/api/v1/public/featured-products")
        assert r.status_code == 200 and r.json() == {"items": [], "total": 0}
    finally:
        app.dependency_overrides.pop(get_db, None)

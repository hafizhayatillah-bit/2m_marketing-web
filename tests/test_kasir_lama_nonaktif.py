"""WP-14: kasir lama (kiosk-web, admin-pos-web, API kiosk/admin_pos FastAPI) dinonaktifkan.

Filenya masih ada di repo sebagai referensi, tapi FastAPI tidak lagi menyajikan atau mendaftarkannya.
"""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.mark.parametrize(
    "method,path",
    [
        ("GET", "/kiosk"),
        ("GET", "/kiosk/"),
        ("GET", "/kiosk/index.html"),
        ("GET", "/kiosk/assets/index.js"),
        ("GET", "/kiosk/sw.js"),
        ("GET", "/admin-pos"),
        ("GET", "/admin-pos/"),
        ("GET", "/admin-pos/sw.js"),
        ("GET", "/api/v1/kiosk/catalog"),
        ("POST", "/api/v1/kiosk/orders"),
        ("POST", "/api/v1/kiosk/payments/webhook/mock"),
        ("POST", "/api/v1/admin/auth/login"),
        ("GET", "/api/v1/admin/auth/me"),
        ("GET", "/api/v1/admin/orders"),
    ],
)
def test_rute_kasir_lama_404(method, path):
    assert client.request(method, path).status_code == 404


@pytest.mark.parametrize("path", ["/", "/product", "/about", "/contact", "/robots.txt", "/health", "/favicon.ico"])
def test_halaman_website_tetap_jalan(path):
    # Halaman yang tidak butuh database; sisanya dicek di website lokal.
    assert client.get(path).status_code == 200

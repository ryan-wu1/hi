import os, sys
from datetime import date
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TODAY = date(2026, 12, 5)


@pytest.fixture
def app(tmp_path):
    from app import create_app
    return create_app(str(tmp_path / "t.db"), today=TODAY)


@pytest.fixture
def client(app):
    c = app.test_client()
    c.post("/api/users", json={"name": "Test A", "zone_id": 3})
    c.post("/api/users", json={"name": "Test B", "zone_id": 1})
    return c


@pytest.fixture
def seeded(tmp_path):
    import seed
    from app import create_app
    db = str(tmp_path / "s.db")
    seed.main(db, TODAY)
    return create_app(db, today=TODAY).test_client()

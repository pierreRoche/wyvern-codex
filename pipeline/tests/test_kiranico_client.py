import os

import pytest

from pipeline.kiranico.client import BASE_URL, KiranicoBadPage, KiranicoCacheMiss, KiranicoClient


class FakeHttp:
    def __init__(self):
        self.urls = []

    def __call__(self, url):
        self.urls.append(url)
        return "<html><p>Quête</p></html>".encode("utf-8")


class FakeTime:
    def __init__(self):
        self.now = 100.0
        self.slept = []

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.slept.append(seconds)
        self.now += seconds


def make_client(tmp_path, **kw):
    http, t = FakeHttp(), FakeTime()
    client = KiranicoClient(tmp_path, http_get=http, sleep=t.sleep, clock=t.clock, **kw)
    return client, http, t


def test_get_fetches_then_serves_from_cache(tmp_path):
    client, http, _ = make_client(tmp_path)
    assert client.get("/fr/mh4u/monstre") == "<html><p>Quête</p></html>"
    assert client.get("/fr/mh4u/monstre") == "<html><p>Quête</p></html>"
    assert http.urls == [BASE_URL + "/fr/mh4u/monstre"]
    assert client.cached_page_count == 1


def test_cache_survives_new_client(tmp_path):
    client, _, _ = make_client(tmp_path)
    client.get("/a")
    other, http, _ = make_client(tmp_path)
    other.get("/a")
    assert http.urls == []


def test_waits_between_network_requests(tmp_path):
    client, _, t = make_client(tmp_path, delay=1.0)
    client.get("/a")
    t.now += 0.25
    client.get("/b")
    assert t.slept == [pytest.approx(0.75)]


def test_offline_raises_on_cache_miss(tmp_path):
    client, http, _ = make_client(tmp_path, offline=True)
    with pytest.raises(KiranicoCacheMiss):
        client.get("/absent")
    assert http.urls == []


def test_interrupted_write_leaves_no_truncated_cache(tmp_path, monkeypatch):
    client, _, _ = make_client(tmp_path)

    def interrupted_replace(src, dst):
        raise OSError("interruption simulée")

    monkeypatch.setattr(os, "replace", interrupted_replace)
    with pytest.raises(OSError):
        client.get("/x")
    assert not client.cache_path("/x").exists()
    assert client.cached_page_count == 0


def test_empty_or_non_html_page_is_rejected_and_not_cached(tmp_path):
    for body in (b"", b"   ", b"Too Many Requests"):
        client = KiranicoClient(tmp_path, http_get=lambda url, b=body: b, sleep=lambda s: None)
        with pytest.raises(KiranicoBadPage):
            client.get("/x")
        assert not client.cache_path("/x").exists()

"""Accès à Kiranico : cache disque systématique et délai entre requêtes."""
import hashlib
import os
import time
import urllib.request
from pathlib import Path
from typing import Callable

from pipeline.text import decode_mixed

BASE_URL = "https://kiranico.com"
USER_AGENT = "MonsterHunterAppli-pipeline/0.1 (usage personnel, requetes espacees et mises en cache)"


class KiranicoCacheMiss(Exception):
    """Page absente du cache alors que le client est hors-ligne."""


class KiranicoBadPage(Exception):
    """Réponse vide ou non HTML : jamais mise en cache."""


def _http_get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


class KiranicoClient:
    def __init__(
        self,
        cache_dir: Path,
        http_get: Callable[[str], bytes] = _http_get,
        delay: float = 1.0,
        offline: bool = False,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.cache_dir = Path(cache_dir)
        self._http_get = http_get
        self.delay = delay
        self.offline = offline
        self._sleep = sleep
        self._clock = clock
        self._last_request: float | None = None

    def cache_path(self, path: str) -> Path:
        digest = hashlib.sha1(path.encode("utf-8")).hexdigest()
        return self.cache_dir / f"{digest}.html"

    def get(self, path: str) -> str:
        cached = self.cache_path(path)
        if cached.exists():
            return decode_mixed(cached.read_bytes())
        if self.offline:
            raise KiranicoCacheMiss(path)
        if self._last_request is not None:
            wait = self.delay - (self._clock() - self._last_request)
            if wait > 0:
                self._sleep(wait)
        data = self._http_get(BASE_URL + path)
        self._last_request = self._clock()
        if not data.strip() or b"<html" not in data[:4096].lower():
            raise KiranicoBadPage(f"Page Kiranico vide ou non HTML : {path}")
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = cached.with_name(cached.name + ".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, cached)
        return decode_mixed(data)

    @property
    def cached_page_count(self) -> int:
        if not self.cache_dir.exists():
            return 0
        return sum(1 for _ in self.cache_dir.glob("*.html"))

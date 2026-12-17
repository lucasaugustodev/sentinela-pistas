"""Patrulha de Pistas — API de coleta (votos, ranking, consenso, exportação).

FastAPI + SQLite (stdlib). Sem autenticação: jogador anônimo identificado por UUID
gerado no navegador + codinome. O servidor conhece o gabarito dos recortes
(tiles.json) e calcula pontuação e precisão por conta própria, então o ranking
não confia em XP enviado pelo cliente.

Rotas:
  POST /v1/players            {id?, codename}              -> {id, codename}
  POST /v1/votes              {player_id, tile_id, vote, aim?, elapsed_ms?} -> {stored, first}
  GET  /v1/leaderboard?limit=50&player_id=...
  GET  /v1/consensus          por candidata: votos, consenso ponderado, miras
  GET  /v1/export.csv         candidatas + consenso, para encaminhar ao órgão
  GET  /v1/stats
  GET  /healthz
"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import sqlite3
import time
import uuid
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, Response
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("PISTAS_DB", ROOT / "data" / "pistas.db"))
TILES_PATH = Path(os.environ.get("PISTAS_TILES", ROOT / "tiles.json"))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
WINDOW_M = 1920.0           # lado da janela exibida (192 px × 10 m)
AIM_HIT_M, AIM_NEAR_M = 200.0, 350.0
MIN_VOTES_CONSENSUS = 3
CONSENSUS_YES, CONSENSUS_NO = 0.7, 0.3

app = FastAPI(title="Patrulha de Pistas API", version="0.1")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["*"], max_age=3600)


def db() -> sqlite3.Connection:
    c = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA busy_timeout=5000")
    return c


def init() -> None:
    with db() as c:
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS players(
              id TEXT PRIMARY KEY, codename TEXT NOT NULL, created_at REAL NOT NULL, last_seen REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS votes(
              id INTEGER PRIMARY KEY, player_id TEXT NOT NULL, tile_id TEXT NOT NULL, vote TEXT NOT NULL,
              aim_x REAL, aim_y REAL, elapsed_ms INTEGER, ip TEXT, created_at REAL NOT NULL,
              UNIQUE(player_id, tile_id));
            CREATE INDEX IF NOT EXISTS votes_tile ON votes(tile_id);
            CREATE TABLE IF NOT EXISTS tiles(
              id TEXT PRIMARY KEY, lat REAL, lon REAL, truth TEXT, kind TEXT, prob REAL, model_says TEXT,
              date_after TEXT, date_before TEXT, scene_after TEXT, cloud_after REAL);
            """
        )
        if TILES_PATH.exists():
            d = json.loads(TILES_PATH.read_text(encoding="utf-8"))
            c.executemany(
                "INSERT OR REPLACE INTO tiles VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                [(t["id"], t["lat"], t["lon"], t["truth"], t["kind"], t["prob"], t["model_says"], t["date_after"], t.get("date_before"), t["scene_after"], t.get("cloud_after")) for t in d["tiles"]],
            )


init()

# ------------------------------------------------------------ rate limit simples
_hits: dict[str, list[float]] = defaultdict(list)


def limited(ip: str, n: int = 90, per: float = 60.0) -> bool:
    now = time.time()
    q = _hits[ip]
    q[:] = [t for t in q if now - t < per]
    if len(q) >= n:
        return True
    q.append(now)
    return False


def client_ip(req: Request) -> str:
    return (req.headers.get("x-forwarded-for") or (req.client.host if req.client else "?")).split(",")[0].strip()


# ------------------------------------------------------------------- modelos
class PlayerIn(BaseModel):
    id: str | None = None
    codename: str = Field(min_length=2, max_length=24)


class VoteIn(BaseModel):
    player_id: str = Field(min_length=8, max_length=64)
    tile_id: str = Field(min_length=1, max_length=16)
    vote: str
    aim: list[float] | None = None
    elapsed_ms: int | None = None


def clean_name(s: str) -> str:
    s = "".join(ch for ch in s.strip() if ch.isprintable())
    return s[:24] or "Patrulheiro"


# --------------------------------------------------------------------- rotas
@app.get("/healthz", response_class=PlainTextResponse)
def healthz() -> str:
    return "ok"


@app.post("/v1/players")
def upsert_player(p: PlayerIn, req: Request):
    if limited(client_ip(req), 30):
        raise HTTPException(429, "devagar")
    pid = p.id if p.id and len(p.id) >= 8 else str(uuid.uuid4())
    now = time.time()
    with db() as c:
        c.execute(
            "INSERT INTO players(id, codename, created_at, last_seen) VALUES(?,?,?,?) "
            "ON CONFLICT(id) DO UPDATE SET codename=excluded.codename, last_seen=excluded.last_seen",
            (pid, clean_name(p.codename), now, now),
        )
    return {"id": pid, "codename": clean_name(p.codename)}


@app.post("/v1/votes")
def post_vote(v: VoteIn, req: Request):
    ip = client_ip(req)
    if limited(ip):
        raise HTTPException(429, "devagar")
    if v.vote not in ("yes", "no", "skip"):
        raise HTTPException(400, "vote deve ser yes|no|skip")
    aim_x = aim_y = None
    if v.aim and len(v.aim) == 2 and all(0 <= a <= 1 for a in v.aim):
        aim_x, aim_y = float(v.aim[0]), float(v.aim[1])
    with db() as c:
        if not c.execute("SELECT 1 FROM tiles WHERE id=?", (v.tile_id,)).fetchone():
            raise HTTPException(404, "recorte desconhecido")
        if not c.execute("SELECT 1 FROM players WHERE id=?", (v.player_id,)).fetchone():
            c.execute("INSERT INTO players VALUES(?,?,?,?)", (v.player_id, "Patrulheiro", time.time(), time.time()))
        cur = c.execute(
            "INSERT OR IGNORE INTO votes(player_id, tile_id, vote, aim_x, aim_y, elapsed_ms, ip, created_at) VALUES(?,?,?,?,?,?,?,?)",
            (v.player_id, v.tile_id, v.vote, aim_x, aim_y, v.elapsed_ms, ip, time.time()),
        )
        first = cur.rowcount == 1
        c.execute("UPDATE players SET last_seen=? WHERE id=?", (time.time(), v.player_id))
        n = c.execute("SELECT COUNT(*) FROM votes WHERE tile_id=?", (v.tile_id,)).fetchone()[0]
    return {"stored": True, "first": first, "votes_on_tile": n}


def _player_scores(c: sqlite3.Connection) -> dict[str, dict]:
    """Pontuação e precisão por jogador, calculadas do gabarito no servidor."""
    rows = c.execute(
        "SELECT v.player_id, v.vote, v.aim_x, v.aim_y, t.truth FROM votes v JOIN tiles t ON t.id=v.tile_id"
    ).fetchall()
    s: dict[str, dict] = defaultdict(lambda: {"answered": 0, "correct": 0, "cand": 0, "aims": 0, "points": 0, "votes": 0})
    for r in rows:
        p = s[r["player_id"]]
        p["votes"] += 1
        if r["truth"] == "desconhecido":
            if r["vote"] != "skip":
                p["cand"] += 1
                p["points"] += 3
            continue
        if r["vote"] == "skip":
            continue
        p["answered"] += 1
        ok = (r["vote"] == "yes") == (r["truth"] == "pista")
        if ok:
            p["correct"] += 1
            p["points"] += 10
            if r["truth"] == "pista" and r["aim_x"] is not None:
                d = math.hypot(r["aim_x"] - .5, r["aim_y"] - .5) * WINDOW_M
                if d <= AIM_HIT_M:
                    p["points"] += 6
                    p["aims"] += 1
                elif d <= AIM_NEAR_M:
                    p["points"] += 3
    for p in s.values():
        p["precision"] = round(p["correct"] / p["answered"], 3) if p["answered"] else None
        # peso do voto no consenso: precisão com pelo menos 5 controles; senão peso base
        p["weight"] = round(0.25 + 0.75 * p["precision"], 3) if p["answered"] >= 5 and p["precision"] is not None else 0.5
    return s


@app.get("/v1/leaderboard")
def leaderboard(limit: int = 50, player_id: str | None = None):
    limit = max(1, min(limit, 200))
    with db() as c:
        scores = _player_scores(c)
        names = {r["id"]: r["codename"] for r in c.execute("SELECT id, codename FROM players")}
        n_votes = c.execute("SELECT COUNT(*) FROM votes").fetchone()[0]
    ranked = sorted(scores.items(), key=lambda kv: (-kv[1]["points"], -(kv[1]["precision"] or 0), -kv[1]["votes"]))
    out = [{"rank": i + 1, "codename": names.get(pid, "Patrulheiro"), "points": s["points"], "precision": s["precision"], "votes": s["votes"], "cand": s["cand"], "aims": s["aims"], "me": pid == player_id} for i, (pid, s) in enumerate(ranked)]
    me = next((r for r in out if r["me"]), None)
    return {"players": len(scores), "votes": n_votes, "top": out[:limit], "me": me}


def _consensus(c: sqlite3.Connection) -> list[dict]:
    scores = _player_scores(c)
    tiles = {r["id"]: dict(r) for r in c.execute("SELECT * FROM tiles WHERE truth='desconhecido'")}
    votes = c.execute("SELECT player_id, tile_id, vote, aim_x, aim_y FROM votes WHERE tile_id IN (%s)" % ",".join("?" * len(tiles)), list(tiles)).fetchall() if tiles else []
    agg: dict[str, dict] = {tid: {"yes": 0, "no": 0, "skip": 0, "w_yes": 0.0, "w_total": 0.0, "aims": []} for tid in tiles}
    for v in votes:
        a = agg[v["tile_id"]]
        a[v["vote"]] += 1
        if v["vote"] == "skip":
            continue
        w = scores.get(v["player_id"], {}).get("weight", 0.5)
        a["w_total"] += w
        if v["vote"] == "yes":
            a["w_yes"] += w
            if v["aim_x"] is not None:
                a["aims"].append((v["aim_x"], v["aim_y"]))
    out = []
    for tid, t in tiles.items():
        a = agg[tid]
        n = a["yes"] + a["no"]
        share = round(a["w_yes"] / a["w_total"], 3) if a["w_total"] else None
        if n >= MIN_VOTES_CONSENSUS and share is not None and share >= CONSENSUS_YES:
            label = "pista_provavel"
        elif n >= MIN_VOTES_CONSENSUS and share is not None and share <= CONSENSUS_NO:
            label = "descartada"
        else:
            label = "em_revisao"
        aim = None
        if a["aims"]:
            mx = sum(x for x, _ in a["aims"]) / len(a["aims"])
            my = sum(y for _, y in a["aims"]) / len(a["aims"])
            # desloca lat/lon pelo centroide das miras (metros a partir do centro da janela)
            dx_m, dy_m = (mx - .5) * WINDOW_M, (.5 - my) * WINDOW_M
            aim = {"n": len(a["aims"]), "lat": round(t["lat"] + dy_m / 111_320.0, 5), "lon": round(t["lon"] + dx_m / (111_320.0 * math.cos(math.radians(t["lat"]))), 5)}
        out.append({"tile_id": tid, "lat": t["lat"], "lon": t["lon"], "radar_prob": t["prob"], "scene": t["scene_after"], "date": t["date_after"], "yes": a["yes"], "no": a["no"], "skip": a["skip"], "weighted_yes_share": share, "consensus": label, "aim": aim})
    out.sort(key=lambda r: (-(r["weighted_yes_share"] or 0), -(r["yes"] + r["no"])))
    return out


@app.get("/v1/consensus")
def consensus():
    with db() as c:
        rows = _consensus(c)
    return {"min_votes": MIN_VOTES_CONSENSUS, "thresholds": [CONSENSUS_NO, CONSENSUS_YES], "candidates": rows}


@app.get("/v1/export.csv")
def export_csv():
    with db() as c:
        rows = _consensus(c)
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["janela", "latitude", "longitude", "cena_sentinel2", "data_imagem", "prob_radar", "votos_pista", "votos_nao", "votos_nao_sei", "share_ponderado_pista", "consenso", "miras_n", "mira_lat", "mira_lon"])
    for r in rows:
        w.writerow([r["tile_id"], r["lat"], r["lon"], r["scene"], r["date"], r["radar_prob"], r["yes"], r["no"], r["skip"], r["weighted_yes_share"] if r["weighted_yes_share"] is not None else "", r["consensus"], r["aim"]["n"] if r["aim"] else 0, r["aim"]["lat"] if r["aim"] else "", r["aim"]["lon"] if r["aim"] else ""])
    return Response(content="﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": "attachment; filename=patrulha-de-pistas-candidatas.csv"})


@app.get("/v1/stats")
def stats():
    with db() as c:
        n_votes = c.execute("SELECT COUNT(*) FROM votes").fetchone()[0]
        n_players = c.execute("SELECT COUNT(*) FROM players").fetchone()[0]
        rows = _consensus(c)
    by = defaultdict(int)
    for r in rows:
        by[r["consensus"]] += 1
    return {"votes": n_votes, "players": n_players, "candidates": len(rows), "consensus": dict(by)}

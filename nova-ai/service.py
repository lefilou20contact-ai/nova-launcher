#!/usr/bin/env python3
"""Local-only HTTP bridge for the NOVA AI classifier.

The service binds exclusively to 127.0.0.1. It never calls an external AI API.
Only load model files that you created and trust yourself.
"""
from __future__ import annotations

import json
import os
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

HOST = "127.0.0.1"
PORT = int(os.environ.get("NOVA_AI_PORT", "8765"))
DATA_DIR = Path(os.environ.get(
    "NOVA_AI_DATA_DIR",
    str(Path.home() / ".local" / "share" / "nova-ai")
)).expanduser().resolve()
MEMORY_FILE = DATA_DIR / "memoire_adaptative.jsonl"
MODEL_FILE = DATA_DIR / "mini_routeur_ia.joblib"
MAX_BODY = 1_048_576
ALLOWED_CATEGORIES = {"OPTIMISATION_PC", "GUIDE_JEU", "DIAGNOSTIC_FPS", "CHAT_GENERAL"}
ALLOWED_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:1420",
    "http://127.0.0.1:1420",
    "http://tauri.localhost",
    "https://tauri.localhost",
    "tauri://localhost",
}

_model = None
_model_error: str | None = None


def load_model() -> None:
    global _model, _model_error
    _model = None
    _model_error = None
    if not MODEL_FILE.is_file():
        _model_error = "Modèle non trouvé."
        return
    try:
        # joblib/pickle files can execute code when loaded. Never load a model
        # downloaded from an untrusted repository.
        _model = joblib.load(MODEL_FILE)
    except Exception as exc:
        _model_error = f"Chargement impossible : {type(exc).__name__}: {exc}"


def memory_stats() -> dict:
    count = 0
    categories: Counter[str] = Counter()
    if MEMORY_FILE.is_file():
        try:
            with MEMORY_FILE.open("r", encoding="utf-8") as stream:
                for line in stream:
                    if not line.strip():
                        continue
                    try:
                        item = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    count += 1
                    category = item.get("categorie")
                    if isinstance(category, str):
                        categories[category] += 1
        except OSError:
            pass
    return {"memory_entries": count, "categories": dict(categories)}


class Handler(BaseHTTPRequestHandler):
    server_version = "NOVA-AI-Beta/0.1"

    def _send(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(raw)

    def _origin_allowed(self) -> bool:
        origin = self.headers.get("Origin")
        return origin is None or origin in ALLOWED_ORIGINS

    def do_OPTIONS(self) -> None:
        if not self._origin_allowed():
            self._send(403, {"error": "Origine non autorisée."})
            return
        self.send_response(204)
        origin = self.headers.get("Origin")
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self) -> None:
        if not self._origin_allowed():
            self._send(403, {"error": "Origine non autorisée."})
            return
        path = urlparse(self.path).path
        if path == "/health":
            self._send(200, {
                "service": "NOVA AI Beta",
                "version": "0.1.0",
                "status": "online",
                "model_loaded": _model is not None,
                "model_error": _model_error,
                "data_directory": str(DATA_DIR),
                **memory_stats(),
            })
        elif path == "/stats":
            self._send(200, {
                "model_loaded": _model is not None,
                "model_error": _model_error,
                **memory_stats(),
            })
        else:
            self._send(404, {"error": "Route inconnue."})

    def do_POST(self) -> None:
        if not self._origin_allowed():
            self._send(403, {"error": "Origine non autorisée."})
            return
        path = urlparse(self.path).path
        if path not in {"/predict", "/ingest", "/train", "/reload"}:
            self._send(404, {"error": "Route inconnue."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._send(413, {"error": "Taille de requête invalide (256 Ko maximum)."})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send(400, {"error": "JSON invalide."})
            return
        if path == "/reload":
            load_model()
            self._send(200, {"model_loaded": _model is not None, "model_error": _model_error})
            return

        if path == "/ingest":
            training_text = payload.get("text") if isinstance(payload, dict) else None
            category = payload.get("category") if isinstance(payload, dict) else None
            source = payload.get("source", "NOVA Admin") if isinstance(payload, dict) else "NOVA Admin"
            if not isinstance(training_text, str) or not training_text.strip():
                self._send(400, {"error": "Le champ text est obligatoire."})
                return
            if len(training_text) > 200_000:
                self._send(413, {"error": "Texte limité à 200 000 caractères."})
                return
            if category not in ALLOWED_CATEGORIES:
                self._send(400, {"error": "Catégorie non autorisée."})
                return
            if not isinstance(source, str) or len(source) > 512:
                self._send(400, {"error": "Source invalide."})
                return
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            blocks = [part.strip() for part in training_text.split("\n\n") if part.strip()]
            if not blocks:
                blocks = [training_text.strip()]
            with MEMORY_FILE.open("a", encoding="utf-8") as stream:
                for block in blocks:
                    stream.write(json.dumps({
                        "categorie": category, "source": source, "texte": block
                    }, ensure_ascii=False) + "\n")
            self._send(200, {"added": len(blocks), **memory_stats()})
            return

        if path == "/train":
            if not MEMORY_FILE.is_file():
                self._send(409, {"error": "La mémoire est vide."})
                return
            texts: list[str] = []
            labels: list[str] = []
            try:
                with MEMORY_FILE.open("r", encoding="utf-8") as stream:
                    for line in stream:
                        if not line.strip():
                            continue
                        item = json.loads(line)
                        sample = item.get("texte")
                        label = item.get("categorie")
                        if isinstance(sample, str) and sample.strip() and label in ALLOWED_CATEGORIES:
                            texts.append(sample)
                            labels.append(label)
            except (OSError, json.JSONDecodeError) as exc:
                self._send(500, {"error": f"Lecture mémoire impossible : {exc}"})
                return
            if len(set(labels)) < 2:
                self._send(409, {"error": "Il faut au moins deux catégories différentes pour entraîner le modèle."})
                return
            try:
                model = make_pipeline(
                    TfidfVectorizer(ngram_range=(1, 2)),
                    LogisticRegression(max_iter=1000)
                )
                model.fit(texts, labels)
                DATA_DIR.mkdir(parents=True, exist_ok=True)
                temporary = MODEL_FILE.with_suffix(".joblib.tmp")
                joblib.dump(model, temporary)
                os.replace(temporary, MODEL_FILE)
                load_model()
                self._send(200, {
                    "trained": _model is not None,
                    "training_entries": len(texts),
                    "categories": sorted(set(labels)),
                    "model_error": _model_error,
                })
            except Exception as exc:
                self._send(500, {"error": f"Entraînement impossible : {type(exc).__name__}: {exc}"})
            return

        text = payload.get("text") if isinstance(payload, dict) else None
        if not isinstance(text, str) or not text.strip():
            self._send(400, {"error": "Le champ text est obligatoire."})
            return
        if len(text) > 10_000:
            self._send(413, {"error": "Texte limité à 10 000 caractères."})
            return
        if _model is None:
            self._send(409, {
                "error": _model_error or "Le modèle n'est pas chargé.",
                "model_loaded": False,
            })
            return
        try:
            prediction = str(_model.predict([text])[0])
            probabilities = _model.predict_proba([text])[0]
            confidence = float(max(probabilities)) * 100
            self._send(200, {
                "prediction": prediction,
                "confidence": round(confidence, 2),
                "model_loaded": True,
            })
        except Exception as exc:
            self._send(500, {"error": f"Prédiction impossible : {type(exc).__name__}: {exc}"})

    def log_message(self, fmt: str, *args) -> None:
        print(f"[NOVA AI] {self.address_string()} - {fmt % args}")


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    load_model()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"NOVA AI Beta écoute sur http://{HOST}:{PORT}")
    print(f"Données locales : {DATA_DIR}")
    print("Aucun appel à un service d'IA externe. Ctrl+C pour arrêter.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt de NOVA AI Beta.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

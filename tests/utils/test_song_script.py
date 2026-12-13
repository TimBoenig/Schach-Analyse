"""Runs the self-check of scripts/song.py (song analysis for videos) on its synthetic track."""
import importlib.util
from pathlib import Path


def test_song_selftest():
    path = Path(__file__).resolve().parents[2] / "scripts" / "song.py"
    spec = importlib.util.spec_from_file_location("song", path)
    song = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(song)
    song.selftest()

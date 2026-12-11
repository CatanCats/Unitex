#!/bin/sh
# Runs Unitex from this folder: http://localhost:8766/Unitex/
cd "$(dirname "$0")" && exec python3 serve.py

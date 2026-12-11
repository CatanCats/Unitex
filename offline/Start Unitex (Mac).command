#!/bin/sh
# Double-click to run Unitex from this folder (uses the Python 3 that comes with macOS's developer tools).
cd "$(dirname "$0")" && exec python3 serve.py

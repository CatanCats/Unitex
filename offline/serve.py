#!/usr/bin/env python3
"""Runs Unitex from this folder on your own computer: http://localhost:8766/Unitex/ (opened for you).
Serves the folder above this one the way GitHub Pages serves the site: /Unitex/<file>, a folder's index.html,
"page" for "page.html", and 404.html for anything missing (the front ends' deep links need that).
Needs only Python 3. Stop it with Ctrl+C or by closing the window."""
import http.server, os, socketserver, sys, threading, webbrowser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
         ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain"}

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def guess_type(self, path):
        return TYPES.get(os.path.splitext(path)[1].lower()) or super().guess_type(path)
    def do_GET(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if not path.startswith("/Unitex/"):
            self.send_response(302); self.send_header("Location", "/Unitex/"); self.end_headers(); return
        rel = http.server.urllib.parse.unquote(path[len("/Unitex/"):])
        f = os.path.normpath(os.path.join(ROOT, rel))
        if not f.startswith(ROOT): self.send_error(403); return
        if os.path.isdir(f):
            if not path.endswith("/"):  # like GitHub Pages: a folder's address ends in "/"
                self.send_response(301); self.send_header("Location", path + "/"); self.end_headers(); return
            f = os.path.join(f, "index.html")
        if not os.path.isfile(f) and os.path.isfile(f.rstrip("/\\") + ".html"): f = f.rstrip("/\\") + ".html"
        status = 200
        if not os.path.isfile(f): f, status = os.path.join(ROOT, "404.html"), 404
        with open(f, "rb") as fh: body = fh.read()
        self.send_response(status)
        self.send_header("Content-Type", self.guess_type(f))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)
    do_HEAD = do_GET

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

if __name__ == "__main__":
    url = f"http://localhost:{PORT}/Unitex/"
    with Server(("127.0.0.1", PORT), Handler) as s:
        print(f"Unitex is running at {url}\nLeave this window open while you use it. Press Ctrl+C to stop.")
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
        try: s.serve_forever()
        except KeyboardInterrupt: pass

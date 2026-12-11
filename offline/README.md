# Unitex offline

This is the whole of Unitex, running from your own computer instead of from catancats.github.io.

1. Unzip the download (you get a folder called `Unitex-main`).
2. Open its `offline` folder and start Unitex:
   - **Windows:** double-click `Start Unitex (Windows).bat`. Nothing to install.
   - **Mac:** double-click `Start Unitex (Mac).command`. The first time, macOS may ask to install Python's developer tools; say yes. If it says the file can't be opened, right-click it › Open.
   - **Linux:** run `./start-unitex-linux.sh` (needs `python3`).
3. Your browser opens at http://localhost:8766/Unitex/. Leave the small window open while you use Unitex; close it to stop.

Unitex's pages, front ends (shop, videos, apps, games, AI chat) and settings all come from this folder.
Searching, news and the shops still read the web, so they need an internet connection. The Unitex Helper
extension works here too (it already allows `localhost`).

Your saved items and settings are kept per address, so the ones you have at catancats.github.io don't appear
here, and the other way round.

package io.github.catancats.unitex;

import android.app.*;
import android.content.*;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.*;
import java.net.*;
import java.security.*;
import java.util.zip.ZipFile;
import org.json.*;

/** Fetches a newer Unitex (site.zip) and a newer app by itself, from the project's GitHub releases. On Android 12 and
 *  later the app installs without asking, once its window has been closed for a few minutes and no browser is using it;
 *  before that, on mobile data, or when Android wants to ask, it offers it. Android itself checks that a new app has
 *  the same signature. */
class Updates {
  private static final String RELEASES = BuildConfig.RELEASES;
  private static final long IDLE = BuildConfig.IDLE_SECONDS * 1000L;
  private static long last, hiddenAt = System.currentTimeMillis(); private static boolean visible, looping, busy;
  private static int ready = -1; private static String readyV; // a newer app, downloaded and waiting for a quiet moment
  private static final Runnable quiet = Updates::installWhenQuiet;

  static void check(MainActivity a) {
    if (System.currentTimeMillis() - last < 3600_000) return;
    last = System.currentTimeMillis();
    new Thread(() -> { try { site(); } catch (Exception e) { /* offline: keep what's here */ } try { app(a); } catch (Exception e) { /* the same */ } }).start();
  }
  /** While it runs with its window closed, too. */
  static void keepChecking() {
    if (looping) return; looping = true;
    App.me.ui.postDelayed(new Runnable() { public void run() { check(App.me.window); App.me.ui.postDelayed(this, 6 * 3600_000L); } }, IDLE);
  }
  static void shown() { visible = true; App.me.ui.removeCallbacks(quiet); }
  static void hidden() { visible = false; hiddenAt = System.currentTimeMillis(); if (ready >= 0) App.me.ui.postDelayed(quiet, IDLE); }
  private static InputStream get(String u) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection(); c.setConnectTimeout(20000); c.setReadTimeout(60000); c.setRequestProperty("Accept", "*/*");
    if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
    return c.getInputStream();
  }
  private static void site() throws Exception {
    App app = App.me; JSONObject want; try (InputStream in = get(RELEASES + "download/site/site.json")) { want = new JSONObject(App.text(in)); }
    if (app.server == null || want.getInt("n") <= App.siteN(app.site)) return;
    File part = new File(app.getFilesDir(), "site.part"); MessageDigest d = MessageDigest.getInstance("SHA-256");
    try (InputStream in = new DigestInputStream(get(RELEASES + "download/site/site.zip"), d); OutputStream out = new FileOutputStream(part)) { App.copy(in, out); }
    StringBuilder hex = new StringBuilder(); for (byte b : d.digest()) hex.append(String.format("%02x", b));
    if (!hex.toString().equals(want.getString("sha256"))) { part.delete(); return; } // a new one is being put up right now
    if (part.renameTo(app.siteFile())) app.useSite(new ZipFile(app.siteFile())); // seen from the next page on
  }
  private static boolean less(String a, String b) { String[] x = a.split("\\."), y = b.split("\\."); for (int i = 0; i < 3; i++) { int p = Integer.parseInt(x[i]), q = Integer.parseInt(y[i]); if (p != q) return p < q; } return false; }
  private static void app(MainActivity a) throws Exception {
    JSONObject r; try (InputStream in = get(BuildConfig.LATEST)) { r = new JSONObject(App.text(in)); }
    String v = r.getString("tag_name").replaceFirst("^v", ""), file = Build.SUPPORTED_64_BIT_ABIS.length > 0 ? "Unitex-Android.apk" : "Unitex-Android-32bit.apk", url = null;
    if (!less(BuildConfig.VERSION_NAME, v)) return;
    JSONArray s = r.getJSONArray("assets"); for (int i = 0; i < s.length(); i++) if (file.equals(s.getJSONObject(i).getString("name")) && v.equals(label(s.getJSONObject(i), v))) url = s.getJSONObject(i).getString("browser_download_url");
    if (url == null) return;
    if (silent(v)) { download(url, v); return; }
    final String u = url; if (a == null) return;
    a.runOnUiThread(() -> { if (!a.isFinishing() && visible) new AlertDialog.Builder(a).setTitle("Unitex " + v + " is ready").setMessage("Install the new version of the app?").setPositiveButton("Update", (d, w) -> install(a, u)).setNegativeButton("Later", null).show(); });
  }
  // By itself: Android 12 or later, once you've let Unitex install apps (Android asks the first time you press Update),
  // not on mobile data (it's a big download), and Android didn't want to ask for this version.
  private static boolean silent(String v) {
    android.net.ConnectivityManager net = App.me.getSystemService(android.net.ConnectivityManager.class);
    return Build.VERSION.SDK_INT >= 31 && App.me.getPackageManager().canRequestPackageInstalls() && !net.isActiveNetworkMetered() && !v.equals(App.me.getSharedPreferences("unitex", 0).getString("askFor", ""));
  }
  private static synchronized void download(String url, String v) throws Exception {
    if (ready >= 0 && v.equals(readyV)) return;
    PackageInstaller pi = App.me.getPackageManager().getPackageInstaller();
    for (PackageInstaller.SessionInfo s : pi.getMySessions()) try { pi.abandonSession(s.getSessionId()); } catch (SecurityException e) { /* already on its way */ }
    int id = session(pi, url, true);
    App.me.ui.post(() -> { ready = id; readyV = v; App.me.ui.removeCallbacks(quiet); App.me.ui.post(quiet); });
  }
  private static void installWhenQuiet() {
    if (ready < 0 || visible || busy) return;
    long now = System.currentTimeMillis(), used = App.me.server == null ? 0 : App.me.server.used, wait = Math.max(hiddenAt, used) + IDLE - now;
    if (App.me.window != null && App.me.window.choosing()) wait = Math.max(wait, IDLE);
    if (wait > 0) { App.me.ui.postDelayed(quiet, wait); return; }
    int id = ready; String v = readyV; ready = -1; busy = true;
    new Thread(() -> { try (PackageInstaller.Session s = App.me.getPackageManager().getPackageInstaller().openSession(id)) { commit(s, id, v); } catch (Exception e) { askNextTime(v); } finally { busy = false; } }).start();
  }
  static void askNextTime(String v) { App.me.getSharedPreferences("unitex", 0).edit().putString("askFor", v).apply(); last = 0; }
  private static int session(PackageInstaller pi, String url, boolean silent) throws IOException {
    PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); p.setAppPackageName(App.me.getPackageName());
    if (silent && Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
    int id = pi.createSession(p);
    try (PackageInstaller.Session s = pi.openSession(id); InputStream in = get(url); OutputStream out = s.openWrite("unitex", 0, -1)) { App.copy(in, out); s.fsync(out); }
    catch (IOException | RuntimeException e) { pi.abandonSession(id); throw e; }
    return id;
  }
  private static void commit(PackageInstaller.Session s, int id, String v) {
    s.commit(PendingIntent.getBroadcast(App.me, id, new Intent(App.me, Installed.class).putExtra("v", v), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
  }
  // The release's Android file can be from an earlier version (its label says which) when only the others were rebuilt.
  private static String label(JSONObject asset, String v) { String l = asset.isNull("label") ? "" : asset.optString("label"); return l.isEmpty() ? v : l; }
  static void install(Activity a, String url) {
    new Thread(() -> {
      PackageInstaller pi = a.getPackageManager().getPackageInstaller();
      try { int id = session(pi, url, false); try (PackageInstaller.Session s = pi.openSession(id)) { commit(s, id, null); } }
      catch (Exception e) { a.runOnUiThread(() -> android.widget.Toast.makeText(a, "Couldn't download the update.", android.widget.Toast.LENGTH_LONG).show()); }
    }).start();
  }
  /** What became of it. When Android wants to ask first: now if you pressed Update, else the next time Unitex is opened. */
  public static class Installed extends BroadcastReceiver {
    @SuppressWarnings("deprecation") @Override public void onReceive(Context c, Intent i) {
      int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -1); String v = i.getStringExtra("v");
      android.util.Log.i("unitex", "update " + v + ": " + st + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
      if (v != null) { if (st != PackageInstaller.STATUS_SUCCESS) askNextTime(v); if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) try { c.getPackageManager().getPackageInstaller().abandonSession(i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)); } catch (RuntimeException e) { /* gone */ } return; }
      if (st != PackageInstaller.STATUS_PENDING_USER_ACTION) return;
      Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
      if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }
  }
  /** Just updated: goes back to answering your browser, which it was doing before. */
  public static class Replaced extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) try { c.startForegroundService(new Intent(c, KeepService.class)); } catch (RuntimeException e) { /* it starts when it's opened */ } }
  }
}

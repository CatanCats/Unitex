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

/** Fetches a newer Unitex (site.zip) by itself, and offers a newer app when there is one. Both from the project's
 *  GitHub releases. Android itself checks that a new app has the same signature. */
class Updates {
  private static final String RELEASES = "https://github.com/CatanCats/Unitex/releases/";
  private static long last;
  static void check(MainActivity a) {
    if (System.currentTimeMillis() - last < 3600_000) return;
    last = System.currentTimeMillis();
    new Thread(() -> { try { site(); } catch (Exception e) { /* offline: keep what's here */ } try { app(a); } catch (Exception e) { /* the same */ } }).start();
  }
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
    JSONObject r; try (InputStream in = get("https://api.github.com/repos/CatanCats/Unitex/releases/latest")) { r = new JSONObject(App.text(in)); }
    String v = r.getString("tag_name").replaceFirst("^v", ""), file = Build.SUPPORTED_64_BIT_ABIS.length > 0 ? "Unitex-Android.apk" : "Unitex-Android-32bit.apk", url = null;
    if (!less(BuildConfig.VERSION_NAME, v)) return;
    JSONArray s = r.getJSONArray("assets"); for (int i = 0; i < s.length(); i++) if (file.equals(s.getJSONObject(i).getString("name")) && v.equals(label(s.getJSONObject(i), v))) url = s.getJSONObject(i).getString("browser_download_url");
    if (url == null) return;
    final String u = url;
    a.runOnUiThread(() -> { if (!a.isFinishing()) new AlertDialog.Builder(a).setTitle("Unitex " + v + " is ready").setMessage("Install the new version of the app?").setPositiveButton("Update", (d, w) -> install(a, u)).setNegativeButton("Later", null).show(); });
  }
  // The release's Android file can be from an earlier version (its label says which) when only the others were rebuilt.
  private static String label(JSONObject asset, String v) { String l = asset.isNull("label") ? "" : asset.optString("label"); return l.isEmpty() ? v : l; }
  static void install(Activity a, String url) {
    new Thread(() -> {
      try {
        PackageInstaller pi = a.getPackageManager().getPackageInstaller(); int id = pi.createSession(new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL));
        try (PackageInstaller.Session s = pi.openSession(id)) {
          try (InputStream in = get(url); OutputStream out = s.openWrite("unitex", 0, -1)) { App.copy(in, out); s.fsync(out); }
          s.commit(PendingIntent.getBroadcast(a, id, new Intent(a, Installed.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
      } catch (Exception e) { a.runOnUiThread(() -> android.widget.Toast.makeText(a, "Couldn't download the update.", android.widget.Toast.LENGTH_LONG).show()); }
    }).start();
  }
  /** Android's own "Install this app?" question. */
  public static class Installed extends BroadcastReceiver {
    @SuppressWarnings("deprecation") @Override public void onReceive(Context c, Intent i) {
      if (i.getIntExtra(PackageInstaller.EXTRA_STATUS, -1) != PackageInstaller.STATUS_PENDING_USER_ACTION) return;
      Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
      if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }
  }
}

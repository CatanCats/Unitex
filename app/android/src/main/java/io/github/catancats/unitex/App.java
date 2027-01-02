package io.github.catancats.unitex;

import android.app.Application;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.io.*;
import java.util.zip.ZipFile;
import org.json.*;
import org.mozilla.geckoview.*;

/** Everything that keeps running while the window is closed: Firefox's engine (GeckoView) with Unitex Helper in it
 *  (extension/, unchanged), the local server, and the hidden page that answers your normal browser. */
public class App extends Application {
  static final String HOME = "http://localhost:" + Server.PORT + "/Unitex/";
  static App me;
  final Handler ui = new Handler(Looper.getMainLooper());
  GeckoRuntime gecko; Server server; GeckoSession relay; MainActivity window; String error; volatile ZipFile site;

  @Override public void onCreate() { super.onCreate(); me = this; }

  File siteFile() { return new File(getFilesDir(), "site.zip"); }
  static int siteN(ZipFile z) { try (InputStream in = z.getInputStream(z.getEntry("site.json"))) { return new JSONObject(text(in)).getInt("n"); } catch (Exception e) { return 0; } }
  static String text(InputStream in) throws IOException { ByteArrayOutputStream b = new ByteArrayOutputStream(); copy(in, b); return b.toString("UTF-8"); }
  static void copy(InputStream in, OutputStream out) throws IOException { byte[] b = new byte[65536]; for (int n; (n = in.read(b)) > 0;) out.write(b, 0, n); }

  /** The newest Unitex on the phone: the app's own, or a later one it fetched (Updates). */
  private ZipFile openSite() throws IOException {
    File f = siteFile(), in = new File(getFilesDir(), "bundled.zip"); String v = BuildConfig.VERSION_NAME;
    android.content.SharedPreferences p = getSharedPreferences("unitex", 0);
    if (!in.exists() || !v.equals(p.getString("bundled", ""))) {
      File t = new File(getFilesDir(), "bundled.part");
      try (InputStream i = getAssets().open("site.zip"); OutputStream o = new FileOutputStream(t)) { copy(i, o); }
      if (!t.renameTo(in)) throw new IOException("can't save Unitex"); p.edit().putString("bundled", v).apply();
    }
    ZipFile own = new ZipFile(in);
    if (f.exists()) try { ZipFile later = new ZipFile(f); if (siteN(later) > siteN(own)) return later; later.close(); f.delete(); } catch (IOException e) { f.delete(); }
    return own;
  }
  void useSite(ZipFile z) { site = z; server.use(z); }

  /** Starts it all once; `then` runs on the main thread when Unitex can be opened. */
  void start(Runnable then) {
    if (relay != null) { then.run(); return; }
    if (gecko == null) gecko = GeckoRuntime.create(this, new GeckoRuntimeSettings.Builder().aboutConfigEnabled(false).consoleOutput(BuildConfig.DEBUG).build());
    new Thread(() -> {
      try {
        synchronized (this) { if (server == null) { // the window and KeepService both start it, at the same moment
          site = openSite(); server = new Server(site, new Server.Host() {
          public JSONObject info() throws JSONException { return new JSONObject().put("app", BuildConfig.VERSION_NAME).put("helper", helper()).put("site", siteN(site)).put("platform", "android"); }
          public void open(String url) { ui.post(() -> { if (window != null) window.openSite(url); }); }
        }); } }
        error = null;
      } catch (Exception e) { Log.e("unitex", "server", e); error = e instanceof java.net.BindException ? "Another app on this phone is using Unitex's port (8766)." : String.valueOf(e.getMessage()); }
      ui.post(() -> {
        if (error != null) { then.run(); return; }
        gecko.getWebExtensionController().ensureBuiltIn("resource://android/assets/extension/", "unitex-helper@catancats.github.io").accept(x -> { hiddenPages(x); openRelay(); then.run(); }, e -> { Log.e("unitex", "helper", e); openRelay(); then.run(); });
      });
    }).start();
  }
  /** Google only finishes its page for a new browser when it's really opened: the helper asks for that (finishGoogle in
   *  extension/background.js), and gets a page nobody sees. Nothing else is opened this way. */
  private void hiddenPages(WebExtension helper) {
    helper.setTabDelegate(new WebExtension.TabDelegate() {
      @Override public GeckoResult<GeckoSession> onNewTab(WebExtension x, WebExtension.CreateTabDetails d) {
        if (d.url == null || !d.url.startsWith("https://www.google.com/search?")) return null;
        GeckoSession s = new GeckoSession(new GeckoSessionSettings.Builder().userAgentMode(GeckoSessionSettings.USER_AGENT_MODE_DESKTOP).build());
        // Nobody sees it, but it has to run as if somebody did, or its script is held back.
        s.setProgressDelegate(new GeckoSession.ProgressDelegate() { @Override public void onPageStart(GeckoSession p, String u) { p.setActive(true); } });
        Runnable close = () -> { if (s.isOpen()) s.close(); };
        s.getWebExtensionController().setTabDelegate(x, new WebExtension.SessionTabDelegate() {
          @Override public GeckoResult<AllowOrDeny> onCloseTab(WebExtension e, GeckoSession closing) { ui.post(close); return GeckoResult.allow(); }
        });
        ui.postDelayed(close, 30000); // whatever happens, it doesn't stay
        return GeckoResult.fromValue(s);
      }
    });
  }
  private void openRelay() {
    if (relay != null) return;
    Updates.keepChecking();
    GeckoSession s = relay = new GeckoSession();
    s.setContentDelegate(new GeckoSession.ContentDelegate() {
      public void onCrash(GeckoSession x) { relay = null; openRelay(); }
      public void onKill(GeckoSession x) { relay = null; openRelay(); }
    });
    s.open(gecko); s.setActive(true); s.setPriorityHint(GeckoSession.PRIORITY_HIGH);
    s.loadUri(HOME + "app/relay.html?k=" + server.key);
  }
  private String helperV;
  String helper() {
    if (helperV == null) try (InputStream in = getAssets().open("extension/manifest.json")) { helperV = new JSONObject(text(in)).getString("version"); } catch (Exception e) { helperV = ""; }
    return helperV;
  }
}

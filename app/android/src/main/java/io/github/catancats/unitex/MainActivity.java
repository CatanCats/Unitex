package io.github.catancats.unitex;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.util.*;
import org.mozilla.geckoview.*;
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.ContentPermission;

/** The app's window: Unitex, full screen. Other sites open in your browser, except a CAPTCHA page the helper needs. */
public class MainActivity extends Activity {
  private FrameLayout root; private GeckoView view, siteView; private GeckoSession page, siteSession;
  private boolean canBack, siteBack, full;
  private GeckoSession.PermissionDelegate.Callback asked; private GeckoResult<GeckoSession.PromptDelegate.PromptResponse> fileWait; private GeckoSession.PromptDelegate.FilePrompt filePrompt;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    root = new FrameLayout(this); setContentView(root);
    root.setOnApplyWindowInsetsListener((v, i) -> { // keep clear of the clock, the notch and the keyboard
      if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets s = full ? android.graphics.Insets.NONE : i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(s.left, s.top, s.right, s.bottom); }
      else v.setPadding(full ? 0 : i.getSystemWindowInsetLeft(), full ? 0 : i.getSystemWindowInsetTop(), full ? 0 : i.getSystemWindowInsetRight(), full ? 0 : i.getSystemWindowInsetBottom());
      return i; });
    App.me.window = this;
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 9);
    App.me.start(() -> {
      if (App.me.error != null) { TextView t = new TextView(this); t.setText("Unitex can't start. " + App.me.error); t.setPadding(60, 60, 60, 60); root.addView(t); return; }
      view = new GeckoView(this); root.addView(view);
      page = session(false); page.open(App.me.gecko); view.setSession(page); page.loadUri(App.HOME);
      handle(getIntent());
      Updates.check(this);
    });
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
  }
  @Override protected void onStop() { super.onStop(); Updates.hidden(); }
  boolean choosing() { return fileWait != null || asked != null; } // a file or a permission is being picked: coming right back
  @Override protected void onStart() { super.onStart(); Updates.shown(); if (page != null) Updates.check(this); try { startForegroundService(new Intent(this, KeepService.class)); } catch (RuntimeException e) { /* Android said no: it runs while it's open */ } }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); handle(i); }
  @Override protected void onDestroy() { if (App.me.window == this) App.me.window = null; if (page != null) page.close(); if (siteSession != null) siteSession.close(); super.onDestroy(); }
  // unitex://open (from Unitex in the browser), with ?url= for a site's own check page.
  private void handle(Intent i) { Uri u = i == null ? null : i.getData(); String s = u == null || !u.isHierarchical() ? null : u.getQueryParameter("url"); if (s != null && s.startsWith("https://") && page != null) openSite(s); setIntent(new Intent()); }

  @SuppressWarnings("deprecation") @Override public void onBackPressed() { back(); }
  private void back() {
    if (full) (siteSession != null ? siteSession : page).exitFullScreen();
    else if (siteSession != null) { if (siteBack) siteSession.goBack(); else closeSite(); }
    else if (page != null && canBack) page.goBack();
    else moveTaskToBack(true);
  }

  private static boolean ours(String u) { return u.startsWith("http://localhost:" + Server.PORT + "/") || u.startsWith("about:") || u.startsWith("blob:") || u.startsWith("data:"); }
  private void outside(String u) { if (!u.matches("(?i)(https?|mailto|tel|geo|market):.*")) return; try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (ActivityNotFoundException e) { Toast.makeText(this, "No app can open this.", Toast.LENGTH_SHORT).show(); } }

  /** Another site's page in the app (its CAPTCHA or cookie question): the answer is remembered for the helper. */
  void openSite(String url) {
    closeSite(); siteBack = false;
    siteSession = session(true); siteSession.open(App.me.gecko); siteView = new GeckoView(this); siteView.setSession(siteSession);
    LinearLayout box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setTag("site"); Button done = new Button(this); done.setText("Done, back to Unitex"); done.setOnClickListener(v -> closeSite());
    box.addView(done, new LinearLayout.LayoutParams(-1, -2)); box.addView(siteView, new LinearLayout.LayoutParams(-1, 0, 1)); root.addView(box); view.setVisibility(View.GONE); // two pages can't be drawn over each other
    siteSession.loadUri(url);
  }
  private void closeSite() { if (siteSession == null) return; siteView.releaseSession(); siteSession.close(); siteSession = null; root.removeView(root.findViewWithTag("site")); view.setVisibility(View.VISIBLE); if (page != null) { page.setActive(true); page.setFocused(false); page.setFocused(true); } }

  private GeckoSession session(boolean site) {
    // A site's check page is opened as the same browser the helper is (extension/background.js, ON_PHONE), or its answer wouldn't count.
    GeckoSession s = new GeckoSession(new GeckoSessionSettings.Builder().userAgentMode(site ? GeckoSessionSettings.USER_AGENT_MODE_DESKTOP : GeckoSessionSettings.USER_AGENT_MODE_MOBILE).build());
    s.setNavigationDelegate(new GeckoSession.NavigationDelegate() {
      public void onCanGoBack(GeckoSession x, boolean can) { if (site) siteBack = can; else canBack = can; }
      public GeckoResult<AllowOrDeny> onLoadRequest(GeckoSession x, LoadRequest r) {
        if (site) return GeckoResult.allow();
        if (r.target == TARGET_WINDOW_NEW) { if (ours(r.uri)) page.loadUri(r.uri); else outside(r.uri); return GeckoResult.deny(); }
        if (ours(r.uri)) return GeckoResult.allow();
        outside(r.uri); return GeckoResult.deny();
      }
      public GeckoResult<GeckoSession> onNewSession(GeckoSession x, String uri) { if (!site && ours(uri)) page.loadUri(uri); else outside(uri); return null; }
    });
    s.setContentDelegate(new GeckoSession.ContentDelegate() {
      public void onFullScreen(GeckoSession x, boolean on) { fullScreen(on); }
      public void onCrash(GeckoSession x) { again(x); }
      public void onKill(GeckoSession x) { again(x); }
      private void again(GeckoSession x) { if (site) closeSite(); else { x.open(App.me.gecko); x.loadUri(App.HOME); } }
      public void onExternalResponse(GeckoSession x, WebResponse r) { if (r.uri.startsWith("https://")) outside(r.uri); else Toast.makeText(MainActivity.this, "Open Unitex in your browser to download this.", Toast.LENGTH_LONG).show(); }
    });
    s.setPermissionDelegate(new GeckoSession.PermissionDelegate() {
      public void onAndroidPermissionsRequest(GeckoSession x, String[] p, Callback cb) { asked = cb; requestPermissions(p, 7); }
      public GeckoResult<Integer> onContentPermissionRequest(GeckoSession x, ContentPermission p) {
        boolean ok = p.permission == PERMISSION_AUTOPLAY_AUDIBLE || p.permission == PERMISSION_AUTOPLAY_INAUDIBLE || p.permission == PERMISSION_STORAGE_ACCESS || (!site && p.uri.startsWith("http://localhost:" + Server.PORT + "/") && (p.permission == PERMISSION_GEOLOCATION || p.permission == PERMISSION_PERSISTENT_STORAGE));
        return GeckoResult.fromValue(ok ? ContentPermission.VALUE_ALLOW : ContentPermission.VALUE_DENY);
      }
    });
    s.setPromptDelegate(new Prompts());
    return s;
  }
  private void fullScreen(boolean on) {
    full = on; int f = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
    getWindow().getDecorView().setSystemUiVisibility(on ? f : 0); if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    root.requestApplyInsets();
  }
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] got) {
    if (code != 7 || asked == null) return; boolean any = false; for (int g : got) any |= g == PackageManager.PERMISSION_GRANTED;
    if (any) asked.grant(); else asked.reject(); asked = null;
  }
  @Override protected void onActivityResult(int code, int result, Intent d) {
    if (code != 8 || fileWait == null) return; List<Uri> u = new ArrayList<>();
    if (result == RESULT_OK && d != null) { if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) u.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) u.add(d.getData()); }
    fileWait.complete(u.isEmpty() ? filePrompt.dismiss() : filePrompt.confirm(this, u.toArray(new Uri[0]))); fileWait = null;
  }

  /** The engine leaves menus (select), alerts and file choices to the app. */
  private class Prompts implements GeckoSession.PromptDelegate {
    private GeckoResult<PromptResponse> show(AlertDialog.Builder b, BasePrompt p, GeckoResult<PromptResponse> r) { b.setOnDismissListener(d -> { if (!p.isComplete()) r.complete(p.dismiss()); }).show(); return r; }
    private AlertDialog.Builder box(String title, String text) { return new AlertDialog.Builder(MainActivity.this).setTitle(title).setMessage(text); }
    public GeckoResult<PromptResponse> onAlertPrompt(GeckoSession s, AlertPrompt p) { return show(box(p.title, p.message).setPositiveButton("OK", null), p, new GeckoResult<>()); }
    public GeckoResult<PromptResponse> onButtonPrompt(GeckoSession s, ButtonPrompt p) {
      GeckoResult<PromptResponse> r = new GeckoResult<>();
      return show(box(p.title, p.message).setPositiveButton("OK", (d, w) -> r.complete(p.confirm(ButtonPrompt.Type.POSITIVE))).setNegativeButton("Cancel", (d, w) -> r.complete(p.confirm(ButtonPrompt.Type.NEGATIVE))), p, r);
    }
    public GeckoResult<PromptResponse> onTextPrompt(GeckoSession s, TextPrompt p) {
      GeckoResult<PromptResponse> r = new GeckoResult<>(); EditText e = new EditText(MainActivity.this); e.setText(p.defaultValue);
      return show(box(p.title, p.message).setView(e).setPositiveButton("OK", (d, w) -> r.complete(p.confirm(e.getText().toString()))).setNegativeButton("Cancel", null), p, r);
    }
    public GeckoResult<PromptResponse> onChoicePrompt(GeckoSession s, ChoicePrompt p) {
      GeckoResult<PromptResponse> r = new GeckoResult<>(); List<ChoicePrompt.Choice> all = new ArrayList<>(); List<String> names = new ArrayList<>(); flat(p.choices, "", all, names);
      CharSequence[] n = names.toArray(new CharSequence[0]); boolean[] on = new boolean[n.length]; int at = -1;
      for (int i = 0; i < n.length; i++) { on[i] = all.get(i).selected; if (on[i] && at < 0) at = i; }
      AlertDialog.Builder b = new AlertDialog.Builder(MainActivity.this).setTitle(p.title);
      if (p.type == ChoicePrompt.Type.MULTIPLE) b.setMultiChoiceItems(n, on, (d, i, v) -> on[i] = v).setPositiveButton("OK", (d, w) -> { List<String> ids = new ArrayList<>(); for (int i = 0; i < on.length; i++) if (on[i]) ids.add(all.get(i).id); r.complete(p.confirm(ids.toArray(new String[0]))); });
      else b.setSingleChoiceItems(n, at, (d, i) -> { if (all.get(i).disabled) return; r.complete(p.confirm(all.get(i).id)); d.dismiss(); });
      return show(b, p, r);
    }
    private void flat(ChoicePrompt.Choice[] c, String group, List<ChoicePrompt.Choice> all, List<String> names) { for (ChoicePrompt.Choice x : c) { if (x.separator) continue; if (x.items != null) flat(x.items, x.label + " › ", all, names); else { all.add(x); names.add(group + x.label); } } }
    public GeckoResult<PromptResponse> onDateTimePrompt(GeckoSession s, DateTimePrompt p) {
      GeckoResult<PromptResponse> r = new GeckoResult<>(); Calendar c = Calendar.getInstance();
      if (p.type == DateTimePrompt.Type.DATE) { DatePickerDialog d = new DatePickerDialog(MainActivity.this, (v, y, m, day) -> r.complete(p.confirm(String.format(Locale.ROOT, "%04d-%02d-%02d", y, m + 1, day))), c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH)); d.setOnDismissListener(x -> { if (!p.isComplete()) r.complete(p.dismiss()); }); d.show(); return r; }
      EditText e = new EditText(MainActivity.this); e.setText(p.defaultValue);
      return show(new AlertDialog.Builder(MainActivity.this).setTitle(p.title).setView(e).setPositiveButton("OK", (d, w) -> r.complete(p.confirm(e.getText().toString()))), p, r);
    }
    public GeckoResult<PromptResponse> onFilePrompt(GeckoSession s, FilePrompt p) {
      if (fileWait != null) return GeckoResult.fromValue(p.dismiss());
      fileWait = new GeckoResult<>(); filePrompt = p; GeckoResult<PromptResponse> r = fileWait;
      Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType(p.mimeTypes != null && p.mimeTypes.length == 1 && p.mimeTypes[0].contains("/") ? p.mimeTypes[0] : "*/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.type == FilePrompt.Type.MULTIPLE);
      try { startActivityForResult(i, 8); } catch (ActivityNotFoundException e) { fileWait = null; return GeckoResult.fromValue(p.dismiss()); }
      return r;
    }
  }
}

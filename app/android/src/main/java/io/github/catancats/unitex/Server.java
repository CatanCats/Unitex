package io.github.catancats.unitex;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.*;
import org.json.*;

/** The app's own small web server, on this device only. The same as app/electron/server.js: it serves Unitex (out of
 *  site.zip) the way GitHub Pages does, and answers Unitex pages in your normal browser through app/relay.html. */
class Server {
  interface Host { JSONObject info() throws JSONException; void open(String url); }
  static final int PORT = 8766;
  private static final List<String> ORIGINS = Arrays.asList("https://catancats.github.io", "http://localhost:" + PORT);
  private static final Map<String, String> TYPES = new HashMap<>();
  static {
    String[] t = { "html", "text/html; charset=utf-8", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "json", "application/json", "svg", "image/svg+xml", "png", "image/png", "jpg", "image/jpeg", "jpeg", "image/jpeg",
      "gif", "image/gif", "webp", "image/webp", "avif", "image/avif", "ico", "image/x-icon", "wasm", "application/wasm", "woff2", "font/woff2", "woff", "font/woff", "ttf", "font/ttf", "txt", "text/plain", "xml", "application/xml",
      "webmanifest", "application/manifest+json", "mp3", "audio/mpeg", "ogg", "audio/ogg", "wav", "audio/wav", "zip", "application/zip" };
    for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]);
  }
  final String key; // only the app's own relay page knows it
  private final Host host;
  volatile long used; // when a browser last asked it for something
  private volatile ZipFile site;
  private final ExecutorService pool = Executors.newCachedThreadPool();
  private final BlockingQueue<JSONObject> jobs = new LinkedBlockingQueue<>();
  private final Map<String, CompletableFuture<String>> waiting = new ConcurrentHashMap<>();
  private final List<ServerSocket> sockets = new ArrayList<>();

  Server(ZipFile site, Host host) throws IOException {
    this.site = site; this.host = host;
    byte[] b = new byte[24]; new SecureRandom().nextBytes(b);
    StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); key = s.toString();
    listen("127.0.0.1");
    try { listen("::1"); } catch (IOException e) { /* no IPv6 here */ }
  }
  private void listen(String address) throws IOException {
    ServerSocket ss = new ServerSocket(); ss.setReuseAddress(true); ss.bind(new InetSocketAddress(InetAddress.getByName(address), PORT), 128);
    sockets.add(ss);
    Thread t = new Thread(() -> { while (!ss.isClosed()) try { Socket c = ss.accept(); pool.execute(() -> serve(c)); } catch (IOException e) { /* closed */ } }, "unitex-server");
    t.setDaemon(true); t.start();
  }
  void use(ZipFile z) { site = z; }

  private static class Req { String method, path; Map<String, String> query = new HashMap<>(), headers = new HashMap<>(); byte[] body = new byte[0]; }

  private static String line(InputStream in) throws IOException {
    ByteArrayOutputStream b = new ByteArrayOutputStream(); int c;
    while ((c = in.read()) != -1 && c != '\n') { if (c != '\r') b.write(c); if (b.size() > 16384) throw new IOException("too long"); }
    return c == -1 && b.size() == 0 ? null : b.toString("UTF-8");
  }
  private void serve(Socket c) {
    try (Socket s = c) {
      s.setSoTimeout(15000); s.setTcpNoDelay(true);
      InputStream in = new BufferedInputStream(s.getInputStream()); OutputStream out = new BufferedOutputStream(s.getOutputStream(), 65536);
      for (;;) { // the connection is kept for the next request
        Req r = read(in);
        if (r == null) return;
        try { handle(r, out); } catch (JSONException | IllegalArgumentException e) { send(out, 400, "text/plain", null, new byte[0]); }
        out.flush();
        if ("close".equalsIgnoreCase(r.headers.get("connection"))) return;
      }
    } catch (Exception e) { /* the browser went away */ }
  }
  private static Req read(InputStream in) throws IOException {
    String first = line(in); if (first == null || first.isEmpty()) return null;
    String[] p = first.split(" "); if (p.length < 2) return null;
    Req r = new Req(); r.method = p[0];
    int q = p[1].indexOf('?');
    r.path = URLDecoder.decode((q < 0 ? p[1] : p[1].substring(0, q)).replace("+", "%2B"), "UTF-8");
    if (q >= 0) for (String kv : p[1].substring(q + 1).split("&")) { int e = kv.indexOf('='); if (e > 0) r.query.put(kv.substring(0, e), kv.substring(e + 1)); }
    for (String h; (h = line(in)) != null && !h.isEmpty();) { int i = h.indexOf(':'); if (i > 0) r.headers.put(h.substring(0, i).trim().toLowerCase(Locale.ROOT), h.substring(i + 1).trim()); if (r.headers.size() > 100) throw new IOException("too many headers"); }
    int n = r.headers.containsKey("content-length") ? Integer.parseInt(r.headers.get("content-length")) : 0;
    if (n < 0 || n > 30_000_000) throw new IOException("too big");
    r.body = new byte[n]; for (int got = 0; got < n;) { int k = in.read(r.body, got, n - got); if (k < 0) throw new EOFException(); got += k; }
    return r;
  }
  private static void head(OutputStream out, int status, String type, Map<String, String> headers, long length) throws IOException {
    StringBuilder h = new StringBuilder("HTTP/1.1 ").append(status).append(status < 300 ? " OK" : status < 400 ? " Moved" : " Error").append("\r\nContent-Type: ").append(type).append("\r\nContent-Length: ").append(length).append("\r\n");
    if (headers != null) for (Map.Entry<String, String> e : headers.entrySet()) h.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
    out.write(h.append("\r\n").toString().getBytes(StandardCharsets.UTF_8));
  }
  private static void send(OutputStream out, int status, String type, Map<String, String> headers, byte[] body) throws IOException { head(out, status, type, headers, body.length); out.write(body); }
  private static void json(OutputStream out, int status, String data, Map<String, String> headers) throws IOException {
    Map<String, String> h = new LinkedHashMap<>(); h.put("Cache-Control", "no-store"); if (headers != null) h.putAll(headers);
    send(out, status, "application/json", h, data.getBytes(StandardCharsets.UTF_8));
  }

  private void handle(Req r, OutputStream out) throws IOException, JSONException, InterruptedException {
    String h = r.headers.get("host");
    // Another website can't pretend to be this address (DNS rebinding).
    if (!("localhost:" + PORT).equals(h) && !("127.0.0.1:" + PORT).equals(h)) { send(out, 403, "text/plain", null, new byte[0]); return; }
    if (r.path.startsWith("/app/")) app(r, r.path.substring(5), out);
    else if (r.method.equals("GET") || r.method.equals("HEAD")) file(r, out);
    else send(out, 405, "text/plain", null, new byte[0]);
  }

  private void app(Req r, String what, OutputStream out) throws IOException, JSONException, InterruptedException {
    // The relay page's side.
    if (what.equals("next") || what.equals("done")) {
      if (!key.equals(r.query.get("k"))) { json(out, 403, "{\"error\":\"not allowed\"}", null); return; }
      if (what.equals("done")) {
        JSONObject d = new JSONObject(new String(r.body, StandardCharsets.UTF_8));
        CompletableFuture<String> w = waiting.remove(d.getString("id")); if (w != null) w.complete(d.getJSONObject("res").toString());
        json(out, 200, "{}", null); return;
      }
      List<JSONObject> list = new ArrayList<>(); JSONObject one = jobs.poll(25, TimeUnit.SECONDS);
      if (one != null) { list.add(one); jobs.drainTo(list); }
      json(out, 200, new JSONArray(list).toString(), null); return;
    }
    // Unitex's side: only Unitex's own pages may ask.
    String origin = r.headers.get("origin");
    if (origin == null && "same-origin".equals(r.headers.get("sec-fetch-site"))) origin = ORIGINS.get(1);
    if (origin == null || !ORIGINS.contains(origin)) { json(out, 403, "{\"error\":\"not allowed\"}", null); return; }
    Map<String, String> cors = new LinkedHashMap<>();
    cors.put("Access-Control-Allow-Origin", origin); cors.put("Vary", "Origin"); cors.put("Access-Control-Allow-Private-Network", "true"); cors.put("Access-Control-Allow-Methods", "GET, POST"); cors.put("Access-Control-Allow-Headers", "Content-Type"); cors.put("Access-Control-Max-Age", "600");
    if (r.method.equals("OPTIONS")) { send(out, 200, "text/plain", cors, new byte[0]); return; }
    if (what.equals("info")) { json(out, 200, host.info().toString(), cors); return; }
    if (!r.method.equals("POST")) { json(out, 405, "{}", cors); return; }
    JSONObject msg = new JSONObject(new String(r.body, StandardCharsets.UTF_8));
    // A site's own page (its CAPTCHA or cookie question), opened in the app, whose cookies the helper uses.
    if (what.equals("open")) { String u = msg.getString("url"); if (u.startsWith("https://")) host.open(u); json(out, 200, "{}", cors); return; }
    if (!what.equals("helper")) { json(out, 404, "{}", cors); return; }
    used = System.currentTimeMillis();
    String id = "a" + UUID.randomUUID(); CompletableFuture<String> w = new CompletableFuture<>();
    waiting.put(id, w); jobs.add(new JSONObject().put("id", id).put("msg", msg));
    String answer;
    try { answer = w.get(45, TimeUnit.SECONDS); } catch (ExecutionException | TimeoutException e) { waiting.remove(id); answer = "{\"error\":\"the app didn't answer\"}"; }
    json(out, 200, answer, cors);
  }

  private void file(Req r, OutputStream out) throws IOException {
    if (!r.path.startsWith("/Unitex/")) { send(out, 302, "text/plain", Collections.singletonMap("Location", "/Unitex/"), new byte[0]); return; }
    ZipFile z = site; String p = r.path.substring(8); int status = 200;
    if (p.isEmpty() || p.endsWith("/")) p += "index.html";
    else if (z.getEntry(p + "/index.html") != null) { send(out, 301, "text/plain", Collections.singletonMap("Location", r.path.replace(" ", "%20") + "/"), new byte[0]); return; }
    ZipEntry e = z.getEntry(p);
    if (e == null) { e = z.getEntry(p + ".html"); if (e != null) p += ".html"; }
    if (e == null) { p = "404.html"; e = z.getEntry(p); status = 404; }
    if (e == null) { send(out, 404, "text/plain", null, new byte[0]); return; }
    String type = TYPES.get(p.substring(p.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT));
    head(out, status, type == null ? "application/octet-stream" : type, Collections.singletonMap("Cache-Control", "no-cache"), e.getSize());
    if (r.method.equals("HEAD")) return;
    byte[] b = new byte[65536]; try (InputStream in = z.getInputStream(e)) { for (int n; (n = in.read(b)) > 0;) out.write(b, 0, n); }
  }
}

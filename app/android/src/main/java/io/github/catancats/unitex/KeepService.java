package io.github.catancats.unitex;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/** Keeps the app answering your normal browser while its window is closed. Its notification has a Stop button. */
public class KeepService extends Service {
  @Override public IBinder onBind(Intent i) { return null; }
  @Override public int onStartCommand(Intent i, int flags, int id) {
    if (i != null && "stop".equals(i.getAction())) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); if (App.me.window != null) App.me.window.finishAndRemoveTask(); App.me.ui.postDelayed(() -> android.os.Process.killProcess(android.os.Process.myPid()), 500); return START_NOT_STICKY; }
    getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("keep", "Running for your browser", NotificationManager.IMPORTANCE_LOW));
    PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE), stop = PendingIntent.getService(this, 1, new Intent(this, KeepService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
    Notification n = new Notification.Builder(this, "keep").setSmallIcon(R.drawable.note).setContentTitle("Unitex is running").setContentText("It can be the helper for Unitex in your browser.").setContentIntent(open).setOngoing(true)
      .addAction(new Notification.Action.Builder(null, "Stop", stop).build()).build();
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(1, n);
    App.me.start(() -> {});
    return START_STICKY;
  }
}

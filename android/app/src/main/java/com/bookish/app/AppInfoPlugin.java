package com.bookish.app;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.os.Build;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.List;

/** How big the installed app is, what it runs on, and how it last ended. */
@CapacitorPlugin(name = "AppInfo")
public class AppInfoPlugin extends Plugin {
    private static final String CRASH_FILE = "last-native-crash.txt";
    private static final int MAX_STACK = 4000;

    @PluginMethod
    public void info(PluginCall call) {
        // The installed APK, plus its split APKs when there are any. This is
        // the app alone: no library, no cache, no settings.
        ApplicationInfo app = getContext().getApplicationInfo();
        long bytes = new File(app.sourceDir).length();
        if (app.splitSourceDirs != null) {
            for (String path : app.splitSourceDirs) bytes += new File(path).length();
        }
        JSObject result = new JSObject();
        result.put("appBytes", bytes);
        result.put("os", "Android " + Build.VERSION.RELEASE);
        result.put("model", Build.MANUFACTURER + " " + Build.MODEL);
        call.resolve(result);
    }

    /**
     * Endings of earlier runs that were not the user's choice: the stack trace
     * saved by the crash handler below, and Android's own record (crashes,
     * freezes and memory kills) since the given time.
     */
    @PluginMethod
    public void endings(PluginCall call) {
        long since = call.getLong("since", 0L);
        JSArray exits = new JSArray();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            ActivityManager manager = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            if (manager != null) {
                List<ApplicationExitInfo> history = manager.getHistoricalProcessExitReasons(null, 0, 10);
                for (ApplicationExitInfo exit : history) {
                    String kind = kindOf(exit.getReason());
                    if (kind == null || exit.getTimestamp() <= since) continue;
                    JSObject row = new JSObject();
                    row.put("kind", kind);
                    row.put("at", exit.getTimestamp());
                    row.put("detail", exit.getDescription() == null ? "" : exit.getDescription());
                    exits.put(row);
                }
            }
        }
        JSObject result = new JSObject();
        result.put("exits", exits);

        File file = new File(getContext().getFilesDir(), CRASH_FILE);
        if (file.exists()) {
            try (FileInputStream in = new FileInputStream(file); ByteArrayOutputStream text = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (int read = in.read(buffer); read > 0; read = in.read(buffer)) text.write(buffer, 0, read);
                result.put("stackAt", file.lastModified());
                result.put("stack", new String(text.toByteArray(), StandardCharsets.UTF_8));
            } catch (Exception ignored) {
                // An unreadable report is dropped with the file below.
            }
            file.delete();
        }
        call.resolve(result);
    }

    private static String kindOf(int reason) {
        switch (reason) {
            case ApplicationExitInfo.REASON_CRASH:
            case ApplicationExitInfo.REASON_CRASH_NATIVE:
                return "native-crash";
            case ApplicationExitInfo.REASON_ANR:
                return "frozen";
            case ApplicationExitInfo.REASON_LOW_MEMORY:
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE:
                return "out-of-memory";
            default:
                return null;
        }
    }

    /** Keeps the stack trace of a crash on disk, then lets Android end the app as usual. */
    static void installCrashHandler(Context context) {
        final File file = new File(context.getApplicationContext().getFilesDir(), CRASH_FILE);
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try (FileOutputStream out = new FileOutputStream(file)) {
                StringWriter text = new StringWriter();
                error.printStackTrace(new PrintWriter(text));
                String stack = text.toString();
                out.write(stack.substring(0, Math.min(MAX_STACK, stack.length())).getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {
                Log.w("AppInfo", "Could not save the crash report");
            }
            if (previous != null) previous.uncaughtException(thread, error);
        });
    }
}

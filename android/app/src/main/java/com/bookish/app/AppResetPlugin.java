package com.bookish.app;

import android.app.ActivityManager;
import android.content.Context;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Android clears only this package's sandbox and terminates its workers. */
@CapacitorPlugin(name = "AppReset")
public class AppResetPlugin extends Plugin {
    @PluginMethod
    public void reset(PluginCall call) {
        if (!call.getBoolean("confirmed", false)) {
            call.reject("Reset requires confirmation.");
            return;
        }
        ActivityManager manager = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        if (manager == null || !manager.clearApplicationUserData()) {
            call.reject("Android could not reset the app.");
        }
        // On success Android kills this process. No callback can survive it.
    }

    /**
     * Settings.Secure.ANDROID_ID is scoped to this app's signing key and
     * survives "Clear data", Reset and reinstalls. App stats hash it into the
     * anonymous device id so a reset phone is still counted as one device.
     * The raw value never leaves the phone.
     */
    @PluginMethod
    public void installKey(PluginCall call) {
        String key = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ANDROID_ID);
        JSObject result = new JSObject();
        result.put("key", key == null ? "" : key);
        call.resolve(result);
    }
}

package com.bookish.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.provider.Telephony;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.List;

/**
 * Sends a share card straight to one social app, for the row of app buttons in
 * ShareCardSheet. Only apps that are installed and accept an image are listed;
 * everything else stays behind Android's own chooser (ApkInstaller.shareImage).
 *
 * Nothing is posted from here: each app opens its own editor or chat picker
 * with the image, and the reader finishes there.
 *
 * The manifest's queries element is what lets this app see the others from
 * Android 11 onwards.
 */
@CapacitorPlugin(name = "ShareTargets")
public class ShareTargetsPlugin extends Plugin {

    private static final String MIME = "image/png";
    private static final int ICON_SIZE = 120;

    /** id, label, package, activity (null: whichever the app offers). */
    private static final String[][] TARGETS = {
        { "instagram-stories", "Stories", "com.instagram.android", "com.instagram.share.handleractivity.StoryShareHandlerActivity" },
        { "whatsapp", "WhatsApp", "com.whatsapp", null },
        { "snapchat", "Snapchat", "com.snapchat.android", null },
        { "instagram-feed", "Instagram", "com.instagram.android", "com.instagram.share.handleractivity.ShareHandlerActivity" },
        { "facebook", "Facebook", "com.facebook.katana", null },
        { "messenger", "Messenger", "com.facebook.orca", null },
        { "tiktok", "TikTok", "com.zhiliaoapp.musically", null },
        { "tiktok-asia", "TikTok", "com.ss.android.ugc.trill", null },
        { "x", "X", "com.twitter.android", null },
        { "threads", "Threads", "com.instagram.barcelona", null },
        { "telegram", "Telegram", "org.telegram.messenger", null },
        { "whatsapp-business", "WA Business", "com.whatsapp.w4b", null },
        { "signal", "Signal", "org.thoughtcrime.securesms", null },
        { "discord", "Discord", "com.discord", null },
        { "reddit", "Reddit", "com.reddit.frontpage", null },
        { "pinterest", "Pinterest", "com.pinterest", null },
        { "linkedin", "LinkedIn", "com.linkedin.android", null },
    };

    @PluginMethod
    public void list(PluginCall call) {
        PackageManager packages = getContext().getPackageManager();
        JSArray targets = new JSArray();
        for (String[] target : TARGETS) {
            if (intentFor(target, null, "") != null) targets.put(describe(packages, target[0], target[1], target[2]));
        }
        String sms = Telephony.Sms.getDefaultSmsPackage(getContext());
        if (sms != null && intentFor(smsTarget(sms), null, "") != null) {
            targets.put(describe(packages, "sms", "Messages", sms));
        }
        JSObject result = new JSObject();
        result.put("targets", targets);
        call.resolve(result);
    }

    @PluginMethod
    public void share(PluginCall call) {
        String id = call.getString("target", "");
        String[] target = null;
        for (String[] candidate : TARGETS) if (candidate[0].equals(id)) target = candidate;
        if ("sms".equals(id)) {
            String sms = Telephony.Sms.getDefaultSmsPackage(getContext());
            if (sms != null) target = smsTarget(sms);
        }
        String data = call.getString("data", "");
        if (target == null || data.isEmpty()) {
            call.reject("Nothing to share.");
            return;
        }

        try {
            File dir = new File(getContext().getCacheDir(), "shared-images");
            if (!dir.exists() && !dir.mkdirs()) throw new java.io.IOException("Share cache could not be created.");
            File file = new File(dir, safeName(call.getString("fileName", "")));
            try (OutputStream out = new FileOutputStream(file)) { out.write(Base64.decode(data, Base64.DEFAULT)); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);

            Intent intent = intentFor(target, uri, call.getString("text", ""));
            if (intent == null) {
                call.reject("The app is no longer available.");
                return;
            }
            // Some apps hand the image to a second process of theirs, which the
            // intent's own grant does not reach.
            getContext().grantUriPermission(target[2], uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("The card could not be opened in that app.", error);
        }
    }

    private static String[] smsTarget(String packageName) {
        return new String[] { "sms", "Messages", packageName, null };
    }

    /** The intent for a target, or null when the app is missing or takes no images. */
    private Intent intentFor(String[] target, Uri uri, String text) {
        PackageManager packages = getContext().getPackageManager();
        Intent intent = new Intent(Intent.ACTION_SEND).setType(MIME).setPackage(target[2]);
        List<ResolveInfo> matches = packages.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
        if (matches.isEmpty()) return null;
        String activity = target[3];
        if (activity == null && matches.size() == 1) activity = matches.get(0).activityInfo.name;
        if (activity != null) {
            boolean offered = false;
            for (ResolveInfo match : matches) offered |= activity.equals(match.activityInfo.name);
            if (!offered) return null;
            intent.setClassName(target[2], activity);
        }
        if (text != null && !text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
        if (uri != null) {
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.setClipData(ClipData.newRawUri("", uri));
        }
        return intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    private JSObject describe(PackageManager packages, String id, String label, String packageName) {
        JSObject item = new JSObject();
        item.put("id", id);
        item.put("label", label);
        try {
            Drawable icon = packages.getApplicationIcon(packageName);
            Bitmap bitmap = Bitmap.createBitmap(ICON_SIZE, ICON_SIZE, Bitmap.Config.ARGB_8888);
            icon.setBounds(0, 0, ICON_SIZE, ICON_SIZE);
            icon.draw(new Canvas(bitmap));
            ByteArrayOutputStream png = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, png);
            bitmap.recycle();
            item.put("icon", "data:image/png;base64," + Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP));
        } catch (PackageManager.NameNotFoundException ignored) {
            // The button falls back to its first letter.
        }
        return item;
    }

    private static String safeName(String name) {
        String clean = name == null ? "" : name.replaceAll("[^a-zA-Z0-9._-]", "-");
        if (clean.isEmpty()) clean = "pages-card.png";
        return clean.toLowerCase().endsWith(".png") ? clean : clean + ".png";
    }
}

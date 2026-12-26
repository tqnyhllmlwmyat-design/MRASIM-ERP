package org.mrasim.app;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native source-feature floor. Android minSdkVersion is intentionally separate
 * from the installed, independently updated Chromium WebView engine.
 */
public final class WebViewCompatibility {
    // Object.hasOwn is required by routing/login (V8 9.3 / Chrome 93).
    // Array.at and optional chaining also appear in the packaged web source.
    public static final int MIN_CHROME_MAJOR=93;
    private static final Pattern CHROME = Pattern.compile("(?:^|[\\s;(])Chrome/([1-9][0-9]{0,8})(?:[.\\s;)]|$)");
    private WebViewCompatibility() {}
    public static int chromeMajor(String userAgent) {
        if (userAgent==null) return -1;
        Matcher matcher=CHROME.matcher(userAgent);
        if(!matcher.find()) return -1;
        try { return Integer.parseInt(matcher.group(1)); }
        catch(NumberFormatException ignored) { return -1; }
    }
    public static boolean isKnownUnsupported(String userAgent) {
        int major=chromeMajor(userAgent);
        // Unknown provider identifiers are not proof of an incompatible engine.
        return major>0 && major<MIN_CHROME_MAJOR;
    }
    public static String notice(String userAgent) {
        int major=chromeMajor(userAgent);
        return "نسخة محرك العرض WebView على هذا الجهاز قديمة ولا تدعم واجهات مراسيم."
            + "\nالإصدار المكتشف: " + (major>0?Integer.toString(major):"غير معروف")
            + " — الحد الأدنى المطلوب: "+MIN_CHROME_MAJOR+"."
            + "\nحدّث Android System WebView أو Google Chrome من متجر التطبيقات، ثم أعد فتح مراسيم."
            + "\nلم تُعدّل بياناتك المحلية.";
    }
}

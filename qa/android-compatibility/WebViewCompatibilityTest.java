package org.mrasim.app;

public final class WebViewCompatibilityTest {
    private static int count=0;
    private static void expect(boolean ok,String label) {
        if(!ok) throw new AssertionError(label);
        count++;
        System.out.println("PASS "+label);
    }
    public static void main(String[] args) {
        expect(WebViewCompatibility.MIN_CHROME_MAJOR==93,"source feature floor Chrome 93");
        String old="Mozilla/5.0 (Linux; Android 10; sdk_gphone_x86_64 Build/Q; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/74.0.3729.157 Mobile Safari/537.36";
        String modern="Mozilla/5.0 (Linux; Android 15; sdk_gphone64_x86_64; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.219 Mobile Safari/537.36";
        expect(WebViewCompatibility.chromeMajor(old)==74,"API29-era UA version parsed");
        expect(WebViewCompatibility.isKnownUnsupported(old),"known old WebView requires notice");
        expect(WebViewCompatibility.chromeMajor(modern)==124,"actual API35 WebView124 UA version parsed");
        expect(!WebViewCompatibility.isKnownUnsupported(modern),"modern WebView remains supported");
        expect(WebViewCompatibility.isKnownUnsupported("Mozilla/5.0 Chrome/92.0.1 Mobile"),"known version 92 does not meet feature floor");
        expect(!WebViewCompatibility.isKnownUnsupported("Mozilla/5.0 Chrome/93.0.0 Mobile"),"exact feature floor does not block");
        expect(WebViewCompatibility.chromeMajor("NotChrome/74.0")<0,"non-Chrome token not mistaken for engine");
        expect(WebViewCompatibility.chromeMajor("Mozilla/5.0 Chrome/74bogus")<0,"malformed version treated as unknown");
        expect(WebViewCompatibility.chromeMajor("Mozilla/5.0 Chrome/999999999999999999999.0")<0,"overflow handled safely");
        expect(!WebViewCompatibility.isKnownUnsupported(null),"missing UA does not introduce a new OS support exclusion");
        expect(!WebViewCompatibility.isKnownUnsupported("UnknownEngine/1.0"),"unknown engine does not falsely claim unsupported");
        expect(WebViewCompatibility.notice(old).contains("WebView"),"Arabic notice names actionable component");
        expect(WebViewCompatibility.notice(old).contains("74"),"notice includes detected major");
        expect(WebViewCompatibility.notice(old).contains("93"),"notice includes required feature floor");
        expect(WebViewCompatibility.notice(old).contains("أعد فتح"),"notice tells user to reopen after manual update");
        System.out.println("WebView compatibility contract passed: "+count);
    }
}

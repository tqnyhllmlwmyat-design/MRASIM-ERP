package org.mrasim.app;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.database.sqlite.SQLiteDatabase;
import android.database.Cursor;
import android.content.ContentValues;
import android.net.Uri;
import android.util.Base64;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.X509Certificate;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.*;
import org.json.*;

public final class MainActivity extends Activity {
    private static final String LOCAL = "https://app.mrasim.invalid/";
    private WebView web;
    private android.widget.LinearLayout splash;
    private SQLiteDatabase db;
    private JSONObject config;
    private final java.net.CookieManager cookies = new java.net.CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private SSLContext tls;
    private String endpoint;
    private byte[] pin;
    private String activeMode = "LOCAL";
    private long connectionRevision = 0;
    private String localEndpoint;
    private String cloudEndpoint;
    private boolean endpointIsLocal=true;
    private long lastProfileCheck = -60000;
    private static byte[] read(InputStream input, int limit) throws IOException {
        try (InputStream in=input; ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[8192]; int n; while((n=in.read(buf))!=-1){if(out.size()+n>limit)throw new IOException("response limit");out.write(buf,0,n);} return out.toByteArray();
        }
    }
    private int brandColor(String name,int fallback){
        int id=getResources().getIdentifier(name,"color",getPackageName());
        return id==0?fallback:getResources().getColor(id,getTheme());
    }
    private void applyBrandChrome(){
        int background=brandColor("brand_background",android.graphics.Color.WHITE);
        int foreground=brandColor("brand_foreground",android.graphics.Color.BLACK);
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
        int flags=getWindow().getDecorView().getSystemUiVisibility();
        boolean lightIcons=android.graphics.Color.red(foreground)>127;
        if(lightIcons)flags&=~android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        else flags|=android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if(android.os.Build.VERSION.SDK_INT>=26){
            if(lightIcons)flags&=~android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            else flags|=android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }
    @Override public void onCreate(Bundle b){super.onCreate(b);try{
        applyBrandChrome();
        config=new JSONObject(new String(read(getAssets().open("site/installation.json"),65536),StandardCharsets.UTF_8));
        endpoint=config.getString("endpoint"); localEndpoint=endpoint; URL u=new URL(endpoint);
        if(!"https".equals(u.getProtocol())||u.getUserInfo()!=null||u.getQuery()!=null||u.getRef()!=null||!endpoint.endsWith("/"))throw new Exception("invalid endpoint");
        String p=config.optString("pin"); if(!p.isEmpty()){
            pin=Base64.decode(p,Base64.DEFAULT); if(pin.length!=32)throw new Exception("invalid certificate pin");
            tls=SSLContext.getInstance("TLS");tls.init(null,new TrustManager[]{new X509TrustManager(){
                public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
                public void checkClientTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{throw new java.security.cert.CertificateException();}
                public void checkServerTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{try{if(c.length==0||!MessageDigest.isEqual(pin,MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded())))throw new Exception();c[0].checkValidity();}catch(Exception e){throw new java.security.cert.CertificateException("Untrusted organization server",e);}}
            }},null);
        }
        web=new WebView(this);
        WebView.setWebContentsDebuggingEnabled(false);
        String webViewUserAgent=web.getSettings().getUserAgentString();
        if(WebViewCompatibility.isKnownUnsupported(webViewUserAgent)){
            web.destroy();web=null;
            showWebViewCompatibilityNotice(webViewUserAgent);
            return;
        }
        db=openOrCreateDatabase("mrasim.db",MODE_PRIVATE,null);db.execSQL("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
        try {
            String saved=new Bridge().get("verified-connection-profile");if(!saved.isEmpty())applyProfile(saved,false);
            try{applyProfile(new String(read(getAssets().open("site/connection-profile.json"),32768),StandardCharsets.UTF_8),true);}catch(Exception ignored){}
        }catch(Exception ignored){}
        android.widget.FrameLayout frame=new android.widget.FrameLayout(this);frame.setBackgroundColor(brandColor("brand_surface",android.graphics.Color.WHITE));web.setBackgroundColor(brandColor("brand_surface",android.graphics.Color.WHITE));frame.addView(web);
        splash=new android.widget.LinearLayout(this);splash.setOrientation(1);splash.setGravity(android.view.Gravity.CENTER);splash.setBackgroundColor(brandColor("brand_background",android.graphics.Color.WHITE));
        android.widget.ImageView logo=new android.widget.ImageView(this);logo.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        logo.setImageResource(getResources().getIdentifier("logo","drawable",getPackageName()));
        int size=(int)(200*getResources().getDisplayMetrics().density);splash.addView(logo,new android.widget.LinearLayout.LayoutParams(size,size));
        android.widget.TextView title=new android.widget.TextView(this);title.setText(config.getString("name"));title.setTextSize(24);title.setTextColor(brandColor("brand_foreground",android.graphics.Color.BLACK));title.setGravity(android.view.Gravity.CENTER);splash.addView(title);
        android.widget.TextView loading=new android.widget.TextView(this);loading.setText("جارٍ التحميل…");loading.setTextColor(brandColor("brand_foreground",android.graphics.Color.BLACK));loading.setGravity(android.view.Gravity.CENTER);splash.addView(loading);
        frame.addView(splash,new android.widget.FrameLayout.LayoutParams(-1,-1));setContentView(frame);setTitle(config.getString("name"));
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(),"MrasimNative");
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView view,String url){if(url.startsWith(LOCAL))view.postDelayed(()->{if(splash!=null)splash.setVisibility(android.view.View.GONE);},500);}
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !r.getUrl().toString().startsWith(LOCAL);}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri uri=r.getUrl();if(!uri.toString().startsWith(LOCAL)||!"GET".equals(r.getMethod()))return blocked();
                String path=uri.getPath();if(path==null||path.contains("..")||path.contains("\\"))return blocked();if(path.equals("/"))path="/index.html";
                try{String mime=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":path.endsWith(".html")?"text/html":path.endsWith(".json")?"application/json":path.endsWith(".png")?"image/png":path.endsWith(".webp")?"image/webp":path.endsWith(".woff2")?"font/woff2":"application/octet-stream";
                    return new WebResourceResponse(mime,"UTF-8",getAssets().open("site"+path));}catch(Exception e){return blocked();}
            }
            private WebResourceResponse blocked(){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));}
        });
        String start=LOCAL;
        String target=config.optString("targetId");
        if(target.matches("[a-f0-9]{32}")){
            if("HALL".equals(config.optString("targetKind")))start+="#/hall/"+target;
            else if("BRANCH".equals(config.optString("targetKind")))start+="#/branch/"+target;
            else if("ORG".equals(config.optString("targetKind")))start+="#/catalog";
        }
        web.loadUrl(start);
    }catch(Exception e){android.widget.TextView t=new android.widget.TextView(this);t.setText("تعذر تهيئة تطبيق مراسيم.");setContentView(t);}}
    private void showWebViewCompatibilityNotice(String userAgent){
        android.widget.LinearLayout panel=new android.widget.LinearLayout(this);
        panel.setOrientation(android.widget.LinearLayout.VERTICAL);
        panel.setGravity(android.view.Gravity.CENTER);
        panel.setBackgroundColor(android.graphics.Color.WHITE);
        int padding=(int)(24*getResources().getDisplayMetrics().density);
        panel.setPadding(padding,padding,padding,padding);
        panel.setLayoutDirection(android.view.View.LAYOUT_DIRECTION_RTL);
        android.widget.TextView title=new android.widget.TextView(this);
        title.setText("يلزم تحديث محرك عرض مراسيم");
        title.setTextSize(22);title.setGravity(android.view.Gravity.CENTER);
        panel.addView(title);
        android.widget.TextView message=new android.widget.TextView(this);
        message.setText(WebViewCompatibility.notice(userAgent));
        message.setTextSize(16);message.setGravity(android.view.Gravity.CENTER);
        message.setPadding(0,padding,0,padding);
        panel.addView(message);
        android.widget.Button retry=new android.widget.Button(this);
        retry.setText("إعادة المحاولة");
        retry.setOnClickListener(v->recreate());
        panel.addView(retry);
        setTitle(config.optString("name","مراسيم"));
        setContentView(panel);
    }
    private SecretKey secret()throws Exception{KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);String alias="mrasim-local-v1";if(!ks.containsAlias(alias)){KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}return (SecretKey)ks.getKey(alias,null);}
    private String protect(String k,String value)throws Exception{Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,secret());c.updateAAD(k.getBytes(StandardCharsets.UTF_8));return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);}
    private String unprotect(String k,String value)throws Exception{String[] a=value.split(":",2);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,Base64.decode(a[0],Base64.DEFAULT)));c.updateAAD(k.getBytes(StandardCharsets.UTF_8));return new String(c.doFinal(Base64.decode(a[1],Base64.DEFAULT)),StandardCharsets.UTF_8);}

    // Broadcast discovery carries no credentials. Every candidate must prove the existing
    // pinned certificate AND the organization id over HTTPS before it can receive requests.

    private void configureConnection(HttpsURLConnection c, boolean pinnedLocal) {
        if(pinnedLocal && tls!=null){c.setSSLSocketFactory(tls.getSocketFactory());c.setHostnameVerifier((h,s)->true);}
        c.setInstanceFollowRedirects(false);
    }
    private synchronized boolean applyProfile(String wire, boolean save) throws Exception {
        if(pin==null || wire.length()>32768)return false;
        JSONObject f=new JSONObject(wire);
        byte[] body=Base64.decode(f.getString("body"),Base64.DEFAULT);
        byte[] sig=Base64.decode(f.getString("signature"),Base64.DEFAULT);
        byte[] certBytes=Base64.decode(f.getString("certificate"),Base64.DEFAULT);
        if(!MessageDigest.isEqual(pin,MessageDigest.getInstance("SHA-256").digest(certBytes)))return false;
        X509Certificate cert=(X509Certificate)java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(certBytes));
        Signature signer=Signature.getInstance("SHA256withRSA");signer.initVerify(cert.getPublicKey());signer.update(body);
        if(!signer.verify(sig))return false;
        JSONObject p=new JSONObject(new String(body,StandardCharsets.UTF_8));
        if(p.getInt("v")!=1 || !config.getString("orgId").equals(p.getString("org")))return false;
        long revision=p.getLong("revision");
        if(revision<=connectionRevision)return false;
        String mode=p.getString("mode"),url=p.getString("endpoint");
        URL u=new URL(url);
        if(!java.util.Arrays.asList("LOCAL","CLOUD","HYBRID").contains(mode)||!"https".equals(u.getProtocol())||u.getUserInfo()!=null||u.getQuery()!=null||u.getRef()!=null||!url.endsWith("/")||url.contains("\\")||url.contains("%")||u.getHost().isEmpty())return false;
        if(!"LOCAL".equals(mode)&&u.getPort()!=-1&&u.getPort()!=443)return false;
        String declaredLocal=localEndpoint;
        if("HYBRID".equals(mode)){
            declaredLocal=p.getString("local_endpoint");URL l=new URL(declaredLocal);
            if(!"https".equals(l.getProtocol())||l.getUserInfo()!=null||l.getQuery()!=null||l.getRef()!=null||!declaredLocal.endsWith("/")||declaredLocal.contains("\\")||declaredLocal.contains("%"))return false;
        }
        if(save&&!new Bridge().put("verified-connection-profile",wire))return false;
        if(!endpoint.equals(url)||!activeMode.equals(mode))cookies.getCookieStore().removeAll();
        activeMode=mode;connectionRevision=revision;
        if("HYBRID".equals(mode)){cloudEndpoint=url;localEndpoint=declaredLocal;endpoint=localEndpoint;endpointIsLocal=true;}
        else{endpoint=url;endpointIsLocal="LOCAL".equals(mode);if(endpointIsLocal)localEndpoint=url;else cloudEndpoint=url;}
        return true;
    }
    private boolean fetchProfile(String base,boolean pinnedLocal) {
        HttpsURLConnection c=null;
        try{
            c=(HttpsURLConnection)new URL(base+"connection.php").openConnection();
            configureConnection(c,pinnedLocal);c.setConnectTimeout(1500);c.setReadTimeout(2500);
            if(c.getResponseCode()!=200)return false;
            return applyProfile(new String(read(c.getInputStream(),32768),StandardCharsets.UTF_8),true);
        }catch(Exception ignored){return false;}finally{if(c!=null)c.disconnect();}
    }
    private void refreshConnectionProfile(){
        long now=android.os.SystemClock.elapsedRealtime();
        if(now-lastProfileCheck<60000)return;lastProfileCheck=now;
        String current=endpoint;
        fetchProfile(current,endpointIsLocal);
        if("HYBRID".equals(activeMode)){
            if(!current.equals(localEndpoint))fetchProfile(localEndpoint,true);
            if("HYBRID".equals(activeMode)&&cloudEndpoint!=null&&!current.equals(cloudEndpoint))fetchProfile(cloudEndpoint,false);
        }
    }

    private long lastDiscovery = -10000;
    private boolean localAddress(InetAddress address) {
        return address instanceof Inet4Address && (address.isSiteLocalAddress() || address.isLinkLocalAddress());
    }
    private boolean probeEndpoint(String candidate) {return probeEndpoint(candidate,true);}
    private boolean probeEndpoint(String candidate,boolean local) {
        HttpsURLConnection c=null;
        try {
            c=(HttpsURLConnection)new URL(candidate+"api.php?r=session").openConnection();
            configureConnection(c,local);
            c.setConnectTimeout(1400);c.setReadTimeout(1800);
            c.setRequestProperty("Accept","application/json");
            if(c.getResponseCode()!=200)return false;
            JSONObject response=new JSONObject(new String(read(c.getInputStream(),262144),StandardCharsets.UTF_8));
            return response.optBoolean("ok") && config.getString("orgId").equals(response.getJSONObject("data").getJSONObject("org").getString("id"));
        }catch(Exception ignored){return false;}finally{if(c!=null)c.disconnect();}
    }
    private boolean discoverEndpoint() {
        if("CLOUD".equals(activeMode)||tls==null || android.os.SystemClock.elapsedRealtime()-lastDiscovery<10000)return false;
        lastDiscovery=android.os.SystemClock.elapsedRealtime();
        try(DatagramSocket socket=new DatagramSocket()){
            socket.setBroadcast(true);socket.setSoTimeout(250);
            byte[] nonceBytes=new byte[16];new SecureRandom().nextBytes(nonceBytes);
            StringBuilder nonce=new StringBuilder();for(byte b:nonceBytes)nonce.append(String.format(java.util.Locale.ROOT,"%02x",b & 255));
            String request="MRASIM/1 "+config.getString("orgId")+" "+nonce;
            byte[] wire=request.getBytes(StandardCharsets.US_ASCII);
            java.util.Set<InetAddress> targets=new java.util.LinkedHashSet<>();
            java.util.Enumeration<NetworkInterface> interfaces=NetworkInterface.getNetworkInterfaces();
            while(interfaces!=null&&interfaces.hasMoreElements()&&targets.size()<8){
                NetworkInterface ni=interfaces.nextElement();if(!ni.isUp()||ni.isLoopback())continue;
                for(InterfaceAddress ia:ni.getInterfaceAddresses()){
                    if(localAddress(ia.getAddress())&&ia.getBroadcast()!=null)targets.add(ia.getBroadcast());
                }
            }
            targets.add(InetAddress.getByName("255.255.255.255"));
            for(InetAddress target:targets){try{socket.send(new DatagramPacket(wire,wire.length,target,43791));}catch(IOException ignored){}}
            long deadline=android.os.SystemClock.elapsedRealtime()+1200;
            int candidates=0;
            while(android.os.SystemClock.elapsedRealtime()<deadline&&candidates<3){
                byte[] buffer=new byte[128];DatagramPacket packet=new DatagramPacket(buffer,buffer.length);
                try{socket.receive(packet);}catch(SocketTimeoutException e){continue;}
                if(packet.getPort()!=43791||!localAddress(packet.getAddress()))continue;
                if(!request.equals(new String(packet.getData(),0,packet.getLength(),StandardCharsets.US_ASCII)))continue;
                String candidate="https://"+packet.getAddress().getHostAddress()+":43790/";
                if(candidate.equals(endpoint))continue;
                candidates++;
                if(probeEndpoint(candidate)){endpoint=candidate;localEndpoint=candidate;endpointIsLocal=true;cookies.getCookieStore().removeAll();return true;}
                if(fetchProfile(candidate,true))return true;
            }
        }catch(Exception ignored){}
        return false;
    }

    private void chooseHybridEndpoint(){
        if(!"HYBRID".equals(activeMode))return;
        String selected=null;boolean local=false;
        if(probeEndpoint(localEndpoint,true)){selected=localEndpoint;local=true;}
        else if(discoverEndpoint()&&endpointIsLocal){selected=endpoint;local=true;}
        else if(cloudEndpoint!=null&&probeEndpoint(cloudEndpoint,false)){selected=cloudEndpoint;}
        if(selected!=null&&(!endpoint.equals(selected)||endpointIsLocal!=local)){
            cookies.getCookieStore().removeAll();endpoint=selected;endpointIsLocal=local;
        }
    }
    public final class Bridge {
        @JavascriptInterface public String installation(){return config.toString();}
        @JavascriptInterface public synchronized String get(String k){try(Cursor c=db.rawQuery("SELECT v FROM kv WHERE k=?",new String[]{k})){return c.moveToFirst()?unprotect(k,c.getString(0)):"";}catch(Exception e){return "";}}
        @JavascriptInterface public synchronized boolean put(String k,String v){if(k.length()>256||v.length()>8_000_000)return false;try{ContentValues c=new ContentValues();c.put("k",k);c.put("v",protect(k,v));return db.insertWithOnConflict("kv",null,c,SQLiteDatabase.CONFLICT_REPLACE)!=-1;}catch(Exception e){return false;}}
        @JavascriptInterface public synchronized String request(String query,String payload,String csrf){
            JSONObject result=new JSONObject(); HttpsURLConnection c=null;
            try{if(query.length()>8192||!query.startsWith("?")||query.contains("#")||payload.length()>12_000_000)throw new Exception();
                Uri q=Uri.parse("https://x/"+query);String r=q.getQueryParameter("r");if(!java.util.Arrays.asList("session","public","state","availability","action").contains(r))throw new Exception();
                if(payload.isEmpty()&&"session".equals(r)){refreshConnectionProfile();chooseHybridEndpoint();}
                URL url=new URL(endpoint+"api.php"+query);c=(HttpsURLConnection)url.openConnection();configureConnection(c,endpointIsLocal);
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(4500);c.setReadTimeout(10000);c.setRequestProperty("Accept","application/json");URI uri=url.toURI();for(java.util.Map.Entry<String,java.util.List<String>> e:cookies.get(uri,java.util.Collections.emptyMap()).entrySet())for(String v:e.getValue())c.addRequestProperty(e.getKey(),v);
                if(!payload.isEmpty()){if(!"action".equals(r))throw new Exception();c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("X-CSRF-Token",csrf);try(OutputStream o=c.getOutputStream()){o.write(payload.getBytes(StandardCharsets.UTF_8));}}
                int status=c.getResponseCode();cookies.put(uri,c.getHeaderFields());InputStream in=status>=400?c.getErrorStream():c.getInputStream();result.put("status",status);result.put("body",in==null?"":new String(read(in,24_000_000),StandardCharsets.UTF_8));
            }catch(Exception e){if(c!=null){c.disconnect();c=null;}if(payload.isEmpty()&&discoverEndpoint())return request(query,payload,csrf);try{result.put("status",0);result.put("body","");}catch(Exception ignored){}}finally{if(c!=null)c.disconnect();}return result.toString();
        }
    }
    @Override protected void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('mrasim:resume'))",null);}
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
}

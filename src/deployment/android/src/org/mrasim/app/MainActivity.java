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
    private SQLiteDatabase db;
    private JSONObject config;
    private final java.net.CookieManager cookies = new java.net.CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private SSLContext tls;
    private String endpoint;
    private byte[] pin;
    private static byte[] read(InputStream input, int limit) throws IOException {
        try (InputStream in=input; ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[8192]; int n; while((n=in.read(buf))!=-1){if(out.size()+n>limit)throw new IOException("response limit");out.write(buf,0,n);} return out.toByteArray();
        }
    }
    @Override public void onCreate(Bundle b){super.onCreate(b);try{
        config=new JSONObject(new String(read(getAssets().open("site/installation.json"),65536),StandardCharsets.UTF_8));
        endpoint=config.getString("endpoint"); URL u=new URL(endpoint);
        if(!"https".equals(u.getProtocol())||u.getUserInfo()!=null||u.getQuery()!=null||u.getRef()!=null||!endpoint.endsWith("/"))throw new Exception("invalid endpoint");
        String p=config.optString("pin"); if(!p.isEmpty()){
            pin=Base64.decode(p,Base64.DEFAULT); if(pin.length!=32)throw new Exception("invalid certificate pin");
            tls=SSLContext.getInstance("TLS");tls.init(null,new TrustManager[]{new X509TrustManager(){
                public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
                public void checkClientTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{throw new java.security.cert.CertificateException();}
                public void checkServerTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{try{if(c.length==0||!MessageDigest.isEqual(pin,MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded())))throw new Exception();c[0].checkValidity();}catch(Exception e){throw new java.security.cert.CertificateException("Untrusted organization server",e);}}
            }},null);
        }
        db=openOrCreateDatabase("mrasim.db",MODE_PRIVATE,null);db.execSQL("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
        web=new WebView(this);setContentView(web);WebView.setWebContentsDebuggingEnabled(false);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(),"MrasimNative");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !r.getUrl().toString().startsWith(LOCAL);}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri uri=r.getUrl();if(!uri.toString().startsWith(LOCAL)||!"GET".equals(r.getMethod()))return blocked();
                String path=uri.getPath();if(path==null||path.contains("..")||path.contains("\\"))return blocked();if(path.equals("/"))path="/index.html";
                try{String mime=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":path.endsWith(".html")?"text/html":path.endsWith(".json")?"application/json":path.endsWith(".png")?"image/png":path.endsWith(".webp")?"image/webp":path.endsWith(".woff2")?"font/woff2":"application/octet-stream";
                    return new WebResourceResponse(mime,"UTF-8",getAssets().open("site"+path));}catch(Exception e){return blocked();}
            }
            private WebResourceResponse blocked(){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));}
        });web.loadUrl(LOCAL);
    }catch(Exception e){android.widget.TextView t=new android.widget.TextView(this);t.setText("تعذر تهيئة تطبيق مراسيم.");setContentView(t);}}
    private SecretKey secret()throws Exception{KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);String alias="mrasim-local-v1";if(!ks.containsAlias(alias)){KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}return (SecretKey)ks.getKey(alias,null);}
    private String protect(String k,String value)throws Exception{Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,secret());c.updateAAD(k.getBytes(StandardCharsets.UTF_8));return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);}
    private String unprotect(String k,String value)throws Exception{String[] a=value.split(":",2);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,Base64.decode(a[0],Base64.DEFAULT)));c.updateAAD(k.getBytes(StandardCharsets.UTF_8));return new String(c.doFinal(Base64.decode(a[1],Base64.DEFAULT)),StandardCharsets.UTF_8);}
    public final class Bridge {
        @JavascriptInterface public String installation(){return config.toString();}
        @JavascriptInterface public synchronized String get(String k){try(Cursor c=db.rawQuery("SELECT v FROM kv WHERE k=?",new String[]{k})){return c.moveToFirst()?unprotect(k,c.getString(0)):"";}catch(Exception e){return "";}}
        @JavascriptInterface public synchronized boolean put(String k,String v){if(k.length()>256||v.length()>8_000_000)return false;try{ContentValues c=new ContentValues();c.put("k",k);c.put("v",protect(k,v));return db.insertWithOnConflict("kv",null,c,SQLiteDatabase.CONFLICT_REPLACE)!=-1;}catch(Exception e){return false;}}
        @JavascriptInterface public synchronized String request(String query,String payload,String csrf){
            JSONObject result=new JSONObject(); HttpsURLConnection c=null;
            try{if(query.length()>8192||!query.startsWith("?")||query.contains("#")||payload.length()>12_000_000)throw new Exception();
                Uri q=Uri.parse("https://x/"+query);String r=q.getQueryParameter("r");if(!java.util.Arrays.asList("session","public","state","availability","action").contains(r))throw new Exception();
                URL url=new URL(endpoint+"api.php"+query);c=(HttpsURLConnection)url.openConnection();if(tls!=null){c.setSSLSocketFactory(tls.getSocketFactory());c.setHostnameVerifier((h,s)->true); /* exact organization certificate is verified by trust manager */}
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(4500);c.setReadTimeout(10000);c.setRequestProperty("Accept","application/json");URI uri=url.toURI();for(java.util.Map.Entry<String,java.util.List<String>> e:cookies.get(uri,java.util.Collections.emptyMap()).entrySet())for(String v:e.getValue())c.addRequestProperty(e.getKey(),v);
                if(!payload.isEmpty()){if(!"action".equals(r))throw new Exception();c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("X-CSRF-Token",csrf);try(OutputStream o=c.getOutputStream()){o.write(payload.getBytes(StandardCharsets.UTF_8));}}
                int status=c.getResponseCode();cookies.put(uri,c.getHeaderFields());InputStream in=status>=400?c.getErrorStream():c.getInputStream();result.put("status",status);result.put("body",in==null?"":new String(read(in,24_000_000),StandardCharsets.UTF_8));
            }catch(Exception e){try{result.put("status",0);result.put("body","");}catch(Exception ignored){}}finally{if(c!=null)c.disconnect();}return result.toString();
        }
    }
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
}

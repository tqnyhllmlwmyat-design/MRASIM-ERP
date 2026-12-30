package org.mrasim.app;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.database.sqlite.SQLiteDatabase;
import android.database.Cursor;
import android.content.ContentValues;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.app.AlertDialog;
import android.provider.OpenableColumns;
import android.widget.Toast;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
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
    private static final int PICK_FILE=4371, SAVE_FILE=4372;
    private final ExecutorService fileIo=Executors.newSingleThreadExecutor();
    private ValueCallback<Uri[]> fileInput;
    private String[] fileAccept;
    private WebMessagePort filePort;
    private boolean fileChannelArming;
    private PendingSave pendingSave;
    private AlertDialog fileConfirm;
    private boolean destroyed;
    private long fileGeneration;
    private static final class PendingSave {
        final String id; final WebMessagePort port; String name,mime; byte[] data; boolean writing;
        PendingSave(String id,WebMessagePort port){this.id=id;this.port=port;}
    }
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
        MobileFileProvider.purgeStale(this);
        web.addJavascriptInterface(new Bridge(),"MrasimNative");
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                return pickFile(view,callback,params);
            }
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap favicon){resetFileDocument();}
            @Override public void onPageFinished(WebView view,String url){
                if(trustedDocument(url)){view.postDelayed(()->{if(splash!=null)splash.setVisibility(android.view.View.GONE);},500);bindFileChannel(view,url);}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !r.isForMainFrame()||!trustedDocument(r.getUrl().toString());}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri uri=r.getUrl();if(!trustedOrigin(uri)||!"GET".equals(r.getMethod()))return blocked();
                String path=uri.getPath();if(path==null||path.contains("..")||path.contains("\\"))return blocked();if(path.equals("/"))path="/index.html";
                try{String mime=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":path.endsWith(".html")?"text/html":path.endsWith(".json")?"application/json":path.endsWith(".png")?"image/png":path.endsWith(".webp")?"image/webp":path.endsWith(".woff2")?"font/woff2":"application/octet-stream";
                    InputStream content=getAssets().open("site"+path);
                    if(path.endsWith(".html")){
                        java.util.Map<String,String> headers=new java.util.HashMap<>();
                        headers.put("Content-Security-Policy","frame-src 'none'; frame-ancestors 'none'; object-src 'none'");
                        return new WebResourceResponse(mime,"UTF-8",200,"OK",headers,content);
                    }
                    return new WebResourceResponse(mime,"UTF-8",content);}catch(Exception e){return blocked();}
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
    private static boolean trustedOrigin(Uri uri){
        return uri!=null&&MobileFilePolicy.exactOrigin(uri.getScheme(),uri.getHost(),uri.getPort(),uri.getUserInfo());
    }
    private static boolean trustedDocument(String url){
        if(url==null)return false;Uri u=Uri.parse(url);
        return trustedOrigin(u)&&u.getQuery()==null&&("/".equals(u.getPath())||"/index.html".equals(u.getPath()));
    }
    private boolean liveDocument(){return !destroyed&&web!=null&&trustedDocument(web.getUrl());}
    private void resetFileDocument(){
        fileGeneration++;fileChannelArming=false;
        if(fileConfirm!=null){fileConfirm.dismiss();fileConfirm=null;}
        if(fileInput!=null){fileInput.onReceiveValue(null);fileInput=null;fileAccept=null;}
        if(pendingSave!=null){PendingSave p=pendingSave;pendingSave=null;if(!p.writing&&p.data!=null)Arrays.fill(p.data,(byte)0);}
        if(filePort!=null){try{filePort.close();}catch(Exception ignored){}filePort=null;}
        MobileFileProvider.clear(this);
    }
    private void bindFileChannel(WebView view,String url){
        if(view!=web||!trustedDocument(url)||!liveDocument()||filePort!=null||fileChannelArming)return;
        // A native-only random document challenge is armed by a fixed
        // top-level evaluation before transferring the origin-bound port.
        // Foreign frame/window messages cannot learn this nonce. The client
        // also rejects synthetic events and WindowProxy senders explicitly.
        fileChannelArming=true;final long generation=fileGeneration;
        final String nonce=java.util.UUID.randomUUID().toString().replace("-","");
        String arm="Boolean(globalThis.MrasimFiles && MrasimFiles.arm("+JSONObject.quote(nonce)+"))";
        view.evaluateJavascript(arm,result->{
            if(generation!=fileGeneration||view!=web||!liveDocument())return;
            fileChannelArming=false;if(!"true".equals(result)||filePort!=null)return;
            try{
                WebMessagePort[] channel=view.createWebMessageChannel();
                filePort=channel[0];
                filePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    @Override public void onMessage(WebMessagePort port,WebMessage message){
                        if(port==filePort&&liveDocument())handleFileMessage(port,message);
                    }
                });
                view.postWebMessage(new WebMessage("MRASIM_FILES_V1:"+nonce,new WebMessagePort[]{channel[1]}),Uri.parse("https://app.mrasim.invalid"));
            }catch(Exception ignored){if(filePort!=null){try{filePort.close();}catch(Exception e){}filePort=null;}}
        });
    }
    private static boolean exactFields(JSONObject j,String... names){
        if(j.length()!=names.length)return false;for(String n:names)if(!j.has(n))return false;return true;
    }
    private static byte[] exactBase64(String wire,int limit) throws Exception{
        if(wire==null||wire.length()>((limit+2)/3)*4||wire.length()%4!=0)throw new Exception();
        byte[] b=Base64.decode(wire,Base64.NO_WRAP);
        if(b.length>limit||!Base64.encodeToString(b,Base64.NO_WRAP).equals(wire)){Arrays.fill(b,(byte)0);throw new Exception();}
        return b;
    }
    private static void verifySignedShape(MobileFilePolicy.Spec spec,byte[] bytes)throws Exception{
        if(!spec.signed)return;
        JSONObject obj=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
        if(spec.extension.equals(".mrasimrecoveryrequest")){
            if(!exactFields(obj,"user","prior_issue_sha256")||!obj.getString("user").matches("[a-f0-9]{32}")||!obj.getString("prior_issue_sha256").matches("[a-f0-9]{64}"))throw new Exception();
            return;
        }
        if(!exactFields(obj,"body","sig"))throw new Exception();
        byte[] body=null,sig=null;
        try{
            body=exactBase64(obj.getString("body"),16384);sig=exactBase64(obj.getString("sig"),64);
            if(sig.length!=64)throw new Exception();
            JSONObject b=new JSONObject(new String(body,StandardCharsets.UTF_8));
            if(spec.extension.equals(".mrasimaccess")){
                if(!"MRASIM_BRANCH_EXTERNAL_ACCESS".equals(b.optString("purpose"))||
                    !exactFields(b,"v","purpose","action","org","partition","node","revision","epoch","lease_sha256","lease_expires_at","user","username","audience","supplier","role","grant","permission","role_code","seat_no","sequence","previous_sha256","issued_at","redeem_by","expires_at","invitation"))throw new Exception();
            }else if(!"MRASIM_BRANCH_EXTERNAL_RECOVERY_PROOF".equals(b.optString("purpose"))||
                !exactFields(b,"v","purpose","org","partition","node","revision","epoch","lease_sha256","lease_expires_at","user","accepted_sequence","accepted_sha256","prior_issue_sha256","issued_at","expires_at","challenge"))throw new Exception();
        }finally{if(body!=null)Arrays.fill(body,(byte)0);if(sig!=null)Arrays.fill(sig,(byte)0);}
    }
    private boolean pickFile(WebView view,ValueCallback<Uri[]> callback,WebChromeClient.FileChooserParams params){
        if(callback==null)return false;
        if(view!=web||!liveDocument()||params==null||params.getMode()!=WebChromeClient.FileChooserParams.MODE_OPEN||fileInput!=null||pendingSave!=null){
            callback.onReceiveValue(null);return true;
        }
        String[] accepts=params.getAcceptTypes();Set<String> mimes=new HashSet<>();
        for(String name:new String[]{"sample.mrasimaccess","sample.mrasimrecovery","sample.mrasimrecoveryrequest","sample.pdf","sample.jpg","sample.png","sample.webp"}){
            MobileFilePolicy.Spec spec=MobileFilePolicy.spec(name);
            if(MobileFilePolicy.requested(spec,accepts)){
                mimes.add(spec.mime);if(spec.signed){mimes.add("application/octet-stream");mimes.add("application/json");mimes.add("text/plain");}
            }
        }
        if(mimes.isEmpty()){callback.onReceiveValue(null);Toast.makeText(this,"هذا النوع من الملفات غير متاح في تطبيق الهاتف.",Toast.LENGTH_SHORT).show();return true;}
        fileInput=callback;fileAccept=accepts==null?new String[0]:accepts.clone();
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");intent.putExtra(Intent.EXTRA_MIME_TYPES,mimes.toArray(new String[0]));
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,false);intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try{startActivityForResult(intent,PICK_FILE);}catch(ActivityNotFoundException|SecurityException e){finishPicker(null);}
        return true;
    }
    private void finishPicker(Uri uri){
        ValueCallback<Uri[]> cb=fileInput;fileInput=null;fileAccept=null;
        if(cb!=null)cb.onReceiveValue(uri==null?null:new Uri[]{uri});
    }
    private static Uri oneContent(Intent data){
        if(data==null)return null;Uri uri=data.getData();android.content.ClipData clip=data.getClipData();
        if(clip!=null){if(clip.getItemCount()!=1)return null;Uri one=clip.getItemAt(0).getUri();if(uri!=null&&!uri.equals(one))return null;uri=one;}
        return uri!=null&&"content".equals(uri.getScheme())?uri:null;
    }
    private void readPicker(Uri uri){
        final long generation=fileGeneration;final String[] accepts=fileAccept;
        fileIo.execute(()->{
            File copy=null;byte[] bytes=null;
            try{
                String name=null;long declared=-1;
                try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
                    if(c!=null&&c.moveToFirst()){
                        int n=c.getColumnIndex(OpenableColumns.DISPLAY_NAME),z=c.getColumnIndex(OpenableColumns.SIZE);
                        if(n>=0&&!c.isNull(n))name=c.getString(n);if(z>=0&&!c.isNull(z))declared=c.getLong(z);
                    }
                }
                MobileFilePolicy.Spec spec=MobileFilePolicy.spec(name);
                if(spec==null||!MobileFilePolicy.requested(spec,accepts)||!MobileFilePolicy.providerMime(spec,getContentResolver().getType(uri))||declared>spec.maxBytes)throw new Exception();
                InputStream in=getContentResolver().openInputStream(uri);if(in==null)throw new Exception();
                bytes=read(in,spec.maxBytes);
                if(!MobileFilePolicy.validBytes(spec,bytes))throw new Exception();verifySignedShape(spec,bytes);
                copy=MobileFileProvider.newPrivateCopy(this);try(OutputStream out=new FileOutputStream(copy)){out.write(bytes);}
                final File ready=copy;final String safeName=name,mime=spec.mime;copy=null;
                runOnUiThread(()->{
                    if(!liveDocument()||generation!=fileGeneration||fileInput==null){ready.delete();return;}
                    finishPicker(MobileFileProvider.publish(this,ready,safeName,mime));
                });
            }catch(Exception e){runOnUiThread(()->{if(generation==fileGeneration&&fileInput!=null){finishPicker(null);Toast.makeText(this,"الملف غير صالح أو تجاوز الحد المسموح.",Toast.LENGTH_SHORT).show();}});}
            finally{if(copy!=null)copy.delete();if(bytes!=null)Arrays.fill(bytes,(byte)0);}
        });
    }
    private void replyFile(WebMessagePort port,String id,boolean ok){
        if(port!=filePort||!liveDocument())return;
        try{port.postMessage(new WebMessage(new JSONObject().put("id",id).put("ok",ok).toString()));}catch(Exception ignored){}
    }
    private void finishSave(PendingSave p,boolean ok){
        if(pendingSave==p)pendingSave=null;
        if(p.data!=null&&!p.writing){Arrays.fill(p.data,(byte)0);p.data=null;}
        replyFile(p.port,p.id,ok);
    }
    private void handleFileMessage(WebMessagePort port,WebMessage message){
        String id="";
        try{
            String raw=message.getData();if(raw==null||raw.length()>24576||message.getPorts()!=null&&message.getPorts().length>0)throw new Exception();
            JSONObject j=new JSONObject(raw);id=j.getString("id");
            if(!id.matches("[a-f0-9]{32}")||pendingSave!=null||fileInput!=null)throw new Exception();
            String kind=j.getString("kind");
            PendingSave p=new PendingSave(id,port);
            if(kind.equals("save")){
                if(!exactFields(j,"id","kind","name","mime","data"))throw new Exception();
                p.name=j.getString("name");p.mime=j.getString("mime");MobileFilePolicy.Spec spec=MobileFilePolicy.spec(p.name);
                if(spec==null||!spec.signed||!MobileFilePolicy.signedSaveName(p.name)||!MobileFilePolicy.providerMime(spec,p.mime))throw new Exception();
                p.data=exactBase64(j.getString("data"),spec.maxBytes);
                try{if(!MobileFilePolicy.validBytes(spec,p.data))throw new Exception();verifySignedShape(spec,p.data);}catch(Exception e){Arrays.fill(p.data,(byte)0);throw e;}
                p.mime=spec.mime;pendingSave=p;
                fileConfirm=new AlertDialog.Builder(this).setTitle("حفظ ملف مراسيم").setMessage(p.name+" ("+p.data.length+" بايت)")
                    .setNegativeButton("إلغاء",(d,w)->finishSave(p,false)).setOnCancelListener(d->finishSave(p,false))
                    .setPositiveButton("اختيار مكان الحفظ",(d,w)->createDocument(p)).show();
            }else if(kind.equals("attachment")){
                if(!exactFields(j,"id","kind","attachmentId"))throw new Exception();
                String attachment=j.getString("attachmentId");if(!attachment.matches("[a-f0-9]{32}"))throw new Exception();
                pendingSave=p;
                fileConfirm=new AlertDialog.Builder(this).setTitle("حفظ المرفق").setMessage("سيتم طلب المرفق من خادم مراسيم وفق صلاحيات حسابك.")
                    .setNegativeButton("إلغاء",(d,w)->finishSave(p,false)).setOnCancelListener(d->finishSave(p,false))
                    .setPositiveButton("متابعة",(d,w)->loadAttachment(p,attachment)).show();
            }else throw new Exception();
        }catch(Exception e){if(id.matches("[a-f0-9]{32}"))replyFile(port,id,false);}
    }
    private void createDocument(PendingSave p){
        if(pendingSave!=p||!liveDocument()||p.data==null){finishSave(p,false);return;}
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(p.mime);intent.putExtra(Intent.EXTRA_TITLE,p.name);intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try{startActivityForResult(intent,SAVE_FILE);}catch(ActivityNotFoundException|SecurityException e){finishSave(p,false);}
    }
    private void loadAttachment(PendingSave p,String id){
        if(pendingSave!=p||!liveDocument()){finishSave(p,false);return;}
        fileIo.execute(()->{
            HttpsURLConnection c=null;byte[] bytes=null;
            try{
                String configuredEndpoint=endpoint;boolean local=endpointIsLocal;
                URL url=new URL(configuredEndpoint+"api.php?r=file&id="+id);
                c=(HttpsURLConnection)url.openConnection();configureConnection(c,local);
                c.setConnectTimeout(4500);c.setReadTimeout(10000);c.setRequestMethod("GET");
                c.setRequestProperty("Accept","application/pdf,image/jpeg,image/png,image/webp");
                URI u=url.toURI();for(java.util.Map.Entry<String,java.util.List<String>> e:cookies.get(u,java.util.Collections.emptyMap()).entrySet())for(String v:e.getValue())c.addRequestProperty(e.getKey(),v);
                if(c.getResponseCode()!=200)throw new Exception();
                cookies.put(u,c.getHeaderFields());String mime=c.getContentType();if(mime==null)throw new Exception();
                mime=mime.split(";",2)[0].trim().toLowerCase(java.util.Locale.ROOT);
                String ext= mime.equals("application/pdf")?".pdf":mime.equals("image/jpeg")?".jpg":mime.equals("image/png")?".png":mime.equals("image/webp")?".webp":null;
                if(ext==null||c.getContentLength()>MobileFilePolicy.ATTACHMENT_MAX)throw new Exception();
                String name="mrasim-attachment-"+id.substring(0,8)+ext;
                String disposition=c.getHeaderField("Content-Disposition");
                if(disposition!=null&&disposition.length()<=1024){
                    int at=disposition.indexOf("filename*=UTF-8''");
                    if(at>=0){String proposed=URLDecoder.decode(disposition.substring(at+17),"UTF-8");MobileFilePolicy.Spec proposedSpec=MobileFilePolicy.spec(proposed);
                        if(proposedSpec!=null&&!proposedSpec.signed&&proposedSpec.mime.equals(mime))name=proposed;}
                }
                bytes=read(c.getInputStream(),MobileFilePolicy.ATTACHMENT_MAX);
                if(!MobileFilePolicy.validBytes(MobileFilePolicy.spec(name),bytes))throw new Exception();
                final byte[] ready=bytes;final String finalName=name,finalMime=mime;bytes=null;
                runOnUiThread(()->{
                    if(pendingSave!=p||!liveDocument()){Arrays.fill(ready,(byte)0);return;}
                    p.name=finalName;p.mime=finalMime;p.data=ready;createDocument(p);
                });
            }catch(Exception e){runOnUiThread(()->finishSave(p,false));}
            finally{if(c!=null)c.disconnect();if(bytes!=null)Arrays.fill(bytes,(byte)0);}
        });
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK_FILE){
            if(fileInput==null)return;Uri uri=result==RESULT_OK?oneContent(data):null;
            if(uri==null||!liveDocument()||(getPackageName()+".mobilefiles").equals(uri.getAuthority())){finishPicker(null);return;}
            readPicker(uri);
        }else if(request==SAVE_FILE){
            PendingSave p=pendingSave;if(p==null)return;Uri uri=result==RESULT_OK?oneContent(data):null;
            if(uri==null||!liveDocument()||p.data==null||(getPackageName()+".mobilefiles").equals(uri.getAuthority())){finishSave(p,false);return;}
            p.writing=true;final byte[] bytes=p.data;
            fileIo.execute(()->{
                boolean success=false;
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){if(out==null)throw new Exception();out.write(bytes);out.flush();success=true;}
                catch(Exception e){success=false;}finally{Arrays.fill(bytes,(byte)0);}
                final boolean ok=success;runOnUiThread(()->{p.writing=false;p.data=null;finishSave(p,ok);});
            });
        }
    }
    @Override protected void onDestroy(){
        destroyed=true;resetFileDocument();fileIo.shutdownNow();super.onDestroy();
    }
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
        if(pinnedLocal){
            if(tls==null||pin==null)throw new IllegalStateException("Missing organization certificate");
            c.setSSLSocketFactory(tls.getSocketFactory());
            // LAN IPs may change; an exact provisioned leaf identifies the
            // enrolled organization. Never accept an arbitrary peer name.
            c.setHostnameVerifier((h,session)->{
                try{
                    java.security.cert.Certificate[] chain=session.getPeerCertificates();
                    if(chain.length==0||!(chain[0] instanceof X509Certificate))return false;
                    ((X509Certificate)chain[0]).checkValidity();
                    return MessageDigest.isEqual(pin,MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded()));
                }catch(Exception e){return false;}
            });
        }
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
        // Atomic compare-and-swap across native WebView bridge instances.
        // Return 1=stored, 0=concurrent edit, -1=storage failure.
        @JavascriptInterface public int compareAndPutDrafts(String expected,String replacement){return compareAndPut("drafts",expected,replacement);}
        @JavascriptInterface public int compareAndPutCommandIds(String expected,String replacement){return compareAndPut("command-retry-ids",expected,replacement);}
        private int compareAndPut(String key,String expected,String replacement){
            if(expected==null||replacement==null||replacement.length()>8_000_000)return -1;
            try{
                db.beginTransaction();
                try{
                    String current="";
                    try(Cursor cursor=db.rawQuery("SELECT v FROM kv WHERE k=?",new String[]{key})){
                        if(cursor.moveToFirst())current=unprotect(key,cursor.getString(0));
                    }
                    if(!current.equals(expected))return 0;
                    ContentValues values=new ContentValues();
                    values.put("k",key);values.put("v",protect(key,replacement));
                    if(db.insertWithOnConflict("kv",null,values,SQLiteDatabase.CONFLICT_REPLACE)==-1)return -1;
                    db.setTransactionSuccessful();return 1;
                } finally {db.endTransaction();}
            }catch(Exception e){return -1;}
        }
        @JavascriptInterface public synchronized String request(String query,String payload,String csrf){
            JSONObject result=new JSONObject(); HttpsURLConnection c=null;
            try{if(query.length()>8192||!query.startsWith("?")||query.contains("#")||payload.length()>12_000_000)throw new Exception();
                Uri q=Uri.parse("https://x/"+query);java.util.List<String> routes=q.getQueryParameters("r");if(routes.size()!=1)throw new Exception();
                String r=routes.get(0);boolean external=MobileFilePolicy.externalPostRoute(r);
                if(external){if(!MobileFilePolicy.externalPostAllowed(r,routes.size(),!payload.isEmpty(),payload.getBytes(StandardCharsets.UTF_8).length,csrf))throw new Exception();}
                else if(!java.util.Arrays.asList("session","public","state","availability","action").contains(r))throw new Exception();
                if(payload.isEmpty()&&"session".equals(r)){refreshConnectionProfile();chooseHybridEndpoint();}
                URL url=new URL(endpoint+"api.php"+query);c=(HttpsURLConnection)url.openConnection();configureConnection(c,endpointIsLocal);
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(4500);c.setReadTimeout(10000);c.setRequestProperty("Accept","application/json");URI uri=url.toURI();for(java.util.Map.Entry<String,java.util.List<String>> e:cookies.get(uri,java.util.Collections.emptyMap()).entrySet())for(String v:e.getValue())c.addRequestProperty(e.getKey(),v);
                if(!payload.isEmpty()){if(!"action".equals(r)&&!external)throw new Exception();c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("X-CSRF-Token",csrf);try(OutputStream o=c.getOutputStream()){o.write(payload.getBytes(StandardCharsets.UTF_8));}}
                int status=c.getResponseCode();cookies.put(uri,c.getHeaderFields());InputStream in=status>=400?c.getErrorStream():c.getInputStream();result.put("status",status);result.put("body",in==null?"":new String(read(in,24_000_000),StandardCharsets.UTF_8));
            }catch(Exception e){if(c!=null){c.disconnect();c=null;}if(payload.isEmpty()&&discoverEndpoint())return request(query,payload,csrf);try{result.put("status",0);result.put("body","");}catch(Exception ignored){}}finally{if(c!=null)c.disconnect();}return result.toString();
        }
    }
    @Override protected void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('mrasim:resume'))",null);}
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
}

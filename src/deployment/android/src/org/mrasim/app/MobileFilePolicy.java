package org.mrasim.app;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Narrow policy shared by the native picker, temporary provider and save path.
 * Content is not trusted merely because it has a permitted name: signatures
 * and attachment authorization are still independently checked by the server.
 */
final class MobileFilePolicy {
    static final int ATTACHMENT_MAX=5*1024*1024;
    static final class Spec {
        final String extension,mime; final int maxBytes; final boolean signed;
        Spec(String extension,String mime,int maxBytes,boolean signed){this.extension=extension;this.mime=mime;this.maxBytes=maxBytes;this.signed=signed;}
    }
    private MobileFilePolicy(){}
    static Spec spec(String name){
        if(name==null||name.length()<1||name.length()>180||name.indexOf('/')>=0||name.indexOf('\\')>=0||name.indexOf(':')>=0||
           name.equals(".")||name.equals("..")||name.startsWith(".") )return null;
        for(int i=0;i<name.length();i++){char c=name.charAt(i);if(Character.isISOControl(c)||Character.getType(c)==Character.FORMAT)return null;}
        int dot=name.lastIndexOf('.');if(dot<1)return null;
        String ext=name.substring(dot).toLowerCase(Locale.ROOT);
        switch(ext){
            case ".mrasimaccess":case ".mrasimrecovery":return new Spec(ext,"application/octet-stream",16384,true);
            case ".mrasimrecoveryrequest":return new Spec(ext,"application/json",4096,true);
            case ".pdf":return new Spec(ext,"application/pdf",ATTACHMENT_MAX,false);
            case ".jpg":case ".jpeg":return new Spec(ext,"image/jpeg",ATTACHMENT_MAX,false);
            case ".png":return new Spec(ext,"image/png",ATTACHMENT_MAX,false);
            case ".webp":return new Spec(ext,"image/webp",ATTACHMENT_MAX,false);
            default:return null;
        }
    }
    static boolean requested(Spec s,String[] accepts){
        if(s==null)return false;
        // Some WebView versions collapse unknown custom extensions to an
        // empty/wildcard accept list. It never widens beyond our explicit policy.
        if(accepts==null||accepts.length==0)return true;
        for(String line:accepts){if(line==null)continue;for(String value:line.split(",")){
            String t=value.trim().toLowerCase(Locale.ROOT);
            if(t.isEmpty()||t.equals("*")||t.equals("*/*")||t.equals(s.extension))return true;
            if(s.signed&&(t.equals("application/octet-stream")||t.equals("application/json")||t.equals("text/plain")))return true;
            if(!s.signed&&(t.equals(s.mime)||(t.equals("image/*")&&s.mime.startsWith("image/"))))return true;
        }}
        return false;
    }
    static boolean providerMime(Spec s,String reported){
        if(s==null)return false;
        String m=reported==null?"":reported.split(";",2)[0].trim().toLowerCase(Locale.ROOT);
        if(m.isEmpty()||m.equals("application/octet-stream"))return true; // independently verify bytes
        if(s.signed)return m.equals("application/json")||m.equals("text/plain")||m.equals(s.mime);
        return m.equals(s.mime);
    }
    static boolean signedSaveName(String name){
        if(spec(name)==null)return false;
        return name.matches("mrasim-external-[a-f0-9]{32}-[1-9][0-9]{0,3}\\.mrasimaccess")||
               name.matches("mrasim-external-recovery-[a-f0-9]{32}\\.mrasimrecovery")||
               name.matches("mrasim-[a-f0-9]{8}\\.mrasimrecoveryrequest");
    }
    private static boolean prefix(byte[] data,int... magic){
        if(data.length<magic.length)return false;
        for(int i=0;i<magic.length;i++)if((data[i]&255)!=magic[i])return false;
        return true;
    }
    static boolean validBytes(Spec s,byte[] data){
        if(s==null||data==null||data.length<1||data.length>s.maxBytes)return false;
        if(s.signed){
            try{
                String text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(data)).toString();
                return text.startsWith("{")&&text.endsWith("}")&&text.indexOf((char)0)<0;
            }catch(CharacterCodingException e){return false;}
        }
        switch(s.mime){
            case "application/pdf":return prefix(data,37,80,68,70,45);
            case "image/jpeg":return prefix(data,255,216,255);
            case "image/png":return prefix(data,137,80,78,71,13,10,26,10);
            case "image/webp":return data.length>=12&&prefix(data,82,73,70,70)&&data[8]==87&&data[9]==69&&data[10]==66&&data[11]==80;
            default:return false;
        }
    }
    static boolean externalPostRoute(String r){
        return "branch-external-options".equals(r)||"branch-external-authorize".equals(r)||
               "branch-external-reexport".equals(r)||"branch-external-recover".equals(r);
    }
    static int externalPostLimit(String r){return "branch-external-recover".equals(r)?32768:externalPostRoute(r)?4096:0;}
    static boolean externalPostAllowed(String route,int occurrences,boolean post,int bytes,String csrf){
        int limit=externalPostLimit(route);
        return limit>0&&occurrences==1&&post&&bytes>0&&bytes<=limit&&csrf!=null&&!csrf.isEmpty()&&csrf.length()<=256;
    }
    static boolean exactOrigin(String scheme,String host,int port,String userInfo){
        return "https".equals(scheme)&&"app.mrasim.invalid".equals(host)&&(port==-1||port==443)&&userInfo==null;
    }
}

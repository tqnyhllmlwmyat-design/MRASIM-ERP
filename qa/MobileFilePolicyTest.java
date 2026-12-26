package org.mrasim.app;
import java.nio.charset.StandardCharsets;
public final class MobileFilePolicyTest {
 private static int n=0;
 private static void check(boolean v,String name){if(!v)throw new AssertionError(name);n++;}
 private static byte[] bytes(String s){return s.getBytes(StandardCharsets.UTF_8);}
 public static void main(String[] args){
  MobileFilePolicy.Spec a=MobileFilePolicy.spec("mrasim-external-0123456789abcdef0123456789abcdef-1.mrasimaccess");
  MobileFilePolicy.Spec r=MobileFilePolicy.spec("mrasim-external-recovery-0123456789abcdef0123456789abcdef.mrasimrecovery");
  MobileFilePolicy.Spec q=MobileFilePolicy.spec("mrasim-01234567.mrasimrecoveryrequest");
  MobileFilePolicy.Spec pdf=MobileFilePolicy.spec("إيصال 01.pdf"),png=MobileFilePolicy.spec("photo.PNG"),jpg=MobileFilePolicy.spec("proof.jpeg"),webp=MobileFilePolicy.spec("proof.webp");
  check(a!=null&&a.maxBytes==16384&&r.maxBytes==16384&&q.maxBytes==4096,"bounded signed file kinds");
  check(pdf.maxBytes==5242880&&pdf.mime.equals("application/pdf"),"PDF cap");
  for(String bad:new String[]{"../a.pdf","C:\\a.pdf","/a.pdf","a.exe","a.mrasimlease","a.p12","a.mrasimseed","a.zip","a.pdf.exe","a\u0000.pdf"}) check(MobileFilePolicy.spec(bad)==null,"deny arbitrary path/type "+bad);
  check(MobileFilePolicy.requested(a,new String[]{".mrasimaccess"}),"requested signed ext");
  check(!MobileFilePolicy.requested(r,new String[]{".mrasimaccess"}),"deny wrong requested signed ext");
  check(MobileFilePolicy.requested(pdf,new String[]{"application/pdf,image/png"}),"requested attachment mime list");
  check(!MobileFilePolicy.requested(a,new String[]{"image/*"}),"deny signed in image picker");
  check(!MobileFilePolicy.requested(pdf,new String[]{".mrasimlease"}),"deny privileged setup file selection");
  check(MobileFilePolicy.requested(a,new String[]{"application/octet-stream"}),"generic MIME from signed picker");
  check(!MobileFilePolicy.requested(pdf,new String[]{"application/octet-stream"}),"generic signed MIME does not widen to attachment");
  check(MobileFilePolicy.providerMime(a,"application/octet-stream")&&MobileFilePolicy.providerMime(a,"application/json"),"signed MIME");
  check(!MobileFilePolicy.providerMime(pdf,"image/png"),"reject contradictory provider MIME");
  check(MobileFilePolicy.providerMime(pdf,"application/octet-stream"),"generic attachment MIME with magic validation");
  check(MobileFilePolicy.validBytes(pdf,bytes("%PDF-1.7"))&&!MobileFilePolicy.validBytes(pdf,bytes("PKZIP")),"PDF magic");
  check(MobileFilePolicy.validBytes(png,new byte[]{(byte)137,80,78,71,13,10,26,10})&&!MobileFilePolicy.validBytes(png,bytes("fake")),"PNG magic");
  check(MobileFilePolicy.validBytes(jpg,new byte[]{(byte)255,(byte)216,(byte)255,1}),"JPEG magic");
  check(MobileFilePolicy.validBytes(webp,bytes("RIFF0000WEBP")),"WebP magic");
  check(MobileFilePolicy.validBytes(a,bytes("{\"body\":\"e30=\",\"sig\":\"x\"}"))&&!MobileFilePolicy.validBytes(a,new byte[]{(byte)255}),"strict signed UTF8");
  check(!MobileFilePolicy.validBytes(a,new byte[16385])&&!MobileFilePolicy.validBytes(q,new byte[4097])&&!MobileFilePolicy.validBytes(pdf,new byte[5242881]),"size caps");
  check(MobileFilePolicy.signedSaveName("mrasim-external-0123456789abcdef0123456789abcdef-1.mrasimaccess")&&!MobileFilePolicy.signedSaveName("arbitrary.mrasimaccess"),"exact generated invitation names");
  check(MobileFilePolicy.signedSaveName("mrasim-external-recovery-0123456789abcdef0123456789abcdef.mrasimrecovery")&&MobileFilePolicy.signedSaveName("mrasim-01234567.mrasimrecoveryrequest"),"exact recovery names");
  for(String good:new String[]{"branch-external-options","branch-external-authorize","branch-external-reexport","branch-external-recover"})check(MobileFilePolicy.externalPostRoute(good),"exact external post route");
  for(String bad:new String[]{"backup","branch-seed-export","branch-credential-authorize","file","branch-external-other"})check(!MobileFilePolicy.externalPostRoute(bad),"deny broad transport "+bad);
  check(MobileFilePolicy.externalPostAllowed("branch-external-authorize",1,true,4096,"csrf"),"exact authorized POST cap");
  check(MobileFilePolicy.externalPostAllowed("branch-external-recover",1,true,32768,"csrf"),"recovery exact cap");
  check(!MobileFilePolicy.externalPostAllowed("branch-external-recover",2,true,100,"csrf"),"duplicate route denied");
  check(!MobileFilePolicy.externalPostAllowed("branch-external-recover",1,false,100,"csrf"),"wrong method denied");
  check(!MobileFilePolicy.externalPostAllowed("branch-external-recover",1,true,32769,"csrf"),"oversize denied");
  check(!MobileFilePolicy.externalPostAllowed("branch-external-recover",1,true,100,""),"missing CSRF denied");
  check(MobileFilePolicy.exactOrigin("https","app.mrasim.invalid",-1,null),"exact local origin");
  check(!MobileFilePolicy.exactOrigin("http","app.mrasim.invalid",-1,null)&&!MobileFilePolicy.exactOrigin("https","app.mrasim.invalid.evil",-1,null)&&!MobileFilePolicy.exactOrigin("https","app.mrasim.invalid",444,null)&&!MobileFilePolicy.exactOrigin("https","app.mrasim.invalid",-1,"user"),"wrong scheme host port userinfo denied");
  System.out.println("PASS "+n+" pure file policy assertions (no Android device)");
 }
}

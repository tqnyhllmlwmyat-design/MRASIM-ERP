using System;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
internal static class StagedPublicSaveProbe {
    static string Digest(string file) { using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","").ToLowerInvariant(); }
    static bool Reject(MethodInfo method,string path,string wire,string sha,string ext,Type expected) {
        try { method.Invoke(null,new object[]{path,wire,sha,ext});return false; }
        catch(TargetInvocationException e){return expected.IsInstanceOfType(e.InnerException);}
    }
    static void Check(bool ok,string label){if(!ok)throw new InvalidOperationException(label);Console.WriteLine("PASS "+label);}
    static int Main(string[] args){
        try{
            var assembly=Assembly.LoadFrom(args[0]);
            var method=assembly.GetType("StagedPublicFileExport",true).GetMethod("WriteNewLocalFile",BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic);
            if(method==null)throw new InvalidOperationException("Missing native writer");
            string scope=args[1],wire="{\"body\":\"synthetic-public\",\"sig\":\"synthetic-public\"}",ext=".mrasimaccept";
            string path=Path.Combine(scope,"proof"+ext),hash;
            using(var sha=SHA256.Create())hash=BitConverter.ToString(sha.ComputeHash(new UTF8Encoding(false).GetBytes(wire))).Replace("-","").ToLowerInvariant();
            method.Invoke(null,new object[]{path,wire,hash,ext});
            Check(Digest(path)==hash,"actual native writer saves exact bytes and SHA");
            Check(Reject(method,path,wire,hash,ext,typeof(IOException))&&Digest(path)==hash,"native writer refuses existing file overwrite");
            string bad=Path.Combine(scope,"bad"+ext);
            Check(Reject(method,bad,wire,new string('0',64),ext,typeof(InvalidOperationException))&&!File.Exists(bad),"native writer rejects altered digest before creating file");
            bad=Path.Combine(scope,"bad.exe");
            Check(Reject(method,bad,wire,hash,ext,typeof(InvalidOperationException))&&!File.Exists(bad),"native writer rejects incorrect public file extension");
            return 0;
        }catch(Exception e){Console.Error.WriteLine("Native writer probe failed: "+e.Message);return 1;}
    }
}

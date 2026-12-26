using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text;
using System.Web.Script.Serialization;

internal static class InstallerCurrentAttemptTest {
    static string root;
    static readonly DateTime started=DateTime.UtcNow.AddSeconds(-2);
    static readonly string token=Guid.NewGuid().ToString("N");
    static readonly JavaScriptSerializer json=new JavaScriptSerializer();
    static MethodInfo require;
    static int count;
    static void Assert(bool valid,string label) { if(!valid)throw new Exception("FAIL "+label); count++;Console.WriteLine("PASS "+label); }
    static bool Accept(int exitCode=0) {
        try {require.Invoke(null,new object[]{root,token,started,exitCode}); return true;}
        catch(TargetInvocationException e) { if(e.InnerException is InvalidOperationException) return false; throw; }
    }
    static string Marker { get{return Path.Combine(root,"runtime","ready.json");} }
    static string Host { get{return Path.Combine(root,"deployment","windows","MRASIM.Desktop.exe");} }
    static Dictionary<string,object> Data() {return new Dictionary<string,object>{
        {"source","bundled offline QA runtime"},{"installedAt",DateTime.UtcNow.ToString("o")},{"networkDownload",false},
        {"vcRuntimeBundled",true},{"vcInstallerExitCode",0},{"restartRequested",false},{"attemptId",token}
    };}
    static void Put(Dictionary<string,object> d) {File.WriteAllText(Marker,json.Serialize(d),new UTF8Encoding(true));}
    public static int Main(){
        try {
            var type=typeof(InstallerEntry).Assembly.GetType("InstallerReadiness");
            require=type==null?null:type.GetMethod("RequireReady",BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public);
            Assert(require!=null,"real compiled installer contains a current-attempt readiness gate");
            var stageGate=type.GetMethod("CanForwardEngineStage",BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public);
            Assert(stageGate!=null,"actual compiled stage gate exists");
            Assert(!(bool)stageGate.Invoke(null,new object[]{"finish","DONE"}),"raw Inno finish DONE cannot precede strict outer readiness");
            Assert((bool)stageGate.Invoke(null,new object[]{"vc","DONE"}),"actual prerequisite completion stage remains visible");
            Assert((bool)stageGate.Invoke(null,new object[]{"finish","RUNNING"}),"final verification in progress may be visible");
            root=Path.Combine(Path.GetTempPath(),"mrasim-current-attempt-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(Path.Combine(root,"runtime"));Directory.CreateDirectory(Path.GetDirectoryName(Host));
            Assert(!Accept(),"nominal engine success without marker or host is refused");
            File.WriteAllBytes(Host,new byte[]{0x4d,0x5a});
            Assert(!Accept(),"nominal engine success with host but missing marker is refused");
            File.WriteAllText(Marker,"broken json");Assert(!Accept(),"corrupt marker refused");
            var d=Data();d["attemptId"]=Guid.NewGuid().ToString("N");Put(d);Assert(!Accept(),"stale token refused");
            d=Data();d["installedAt"]=started.AddMinutes(-1).ToString("o");Put(d);Assert(!Accept(),"old completion timestamp refused");
            d=Data();d["installedAt"]=DateTime.UtcNow.AddHours(1).ToString("o");Put(d);Assert(!Accept(),"future completion timestamp refused");
            d=Data();d["source"]="not official bundled runtime";Put(d);Assert(!Accept(),"wrong marker source refused");
            d=Data();d["networkDownload"]=true;Put(d);Assert(!Accept(),"unexpected network runtime refused");
            d=Data();d["vcInstallerExitCode"]=1;Put(d);Assert(!Accept(),"failed prerequisite marker refused");
            d=Data();d["extra"]=true;Put(d);Assert(!Accept(),"unknown schema field refused");
            d=Data();Put(d);File.WriteAllText(Marker,json.Serialize(d).Replace("\"networkDownload\":false","\"networkDownload\":true,\"networkDownload\":false"));Assert(!Accept(),"duplicate marker field refused");
            Put(Data());File.SetLastWriteTimeUtc(Marker,started.AddMinutes(-1));Assert(!Accept(),"stale physical ready marker refused");
            d=Data();d.Remove("restartRequested");Put(d);Assert(!Accept(),"missing schema field refused");
            d=Data();d["networkDownload"]="false";Put(d);Assert(!Accept(),"string instead of boolean refused");
            d=Data();d["restartRequested"]=true;Put(d);Assert(!Accept(),"inconsistent restart flag refused");
            Put(Data());Assert(!Accept(1),"nonzero engine exit refused even with valid marker");
            Assert(Accept(),"valid current marker and host accepted for exit 0");
            Assert(Accept(3010),"valid current marker and host accepted for explicit restart code");
            File.WriteAllBytes(Host,new byte[0]);Assert(!Accept(),"empty host refused on revalidation");
            File.Delete(Host);Directory.CreateDirectory(Host);Assert(!Accept(),"directory posing as host refused");
            Directory.Delete(Host);File.WriteAllBytes(Host,new byte[]{0x4d,0x5a});Put(Data());
            File.Delete(Marker);Assert(!Accept(),"ready marker removed before Open refused");
            return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
        finally{if(root!=null && Directory.Exists(root))Directory.Delete(root,true);}
    }
}
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
internal static class NativeShellStartInfoTest {
    static void Check(bool condition,string label){if(!condition)throw new Exception("FAIL "+label);Console.WriteLine("PASS "+label);}
    public static int Main(){
        try{
            string inherited=Environment.GetEnvironmentVariable("PSModulePath");
            string trusted=Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0","Modules");
            string exe=Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0","powershell.exe");
            foreach(Type t in new[]{typeof(InstallerEntry),typeof(DesktopHost)}){
                var method=t.GetMethod("NativePowerShellStartInfo",BindingFlags.Static|BindingFlags.NonPublic|BindingFlags.Public);
                Check(method!=null,t.Name+" real trusted native child factory exists");
                var start=(ProcessStartInfo)method.Invoke(null,null);
                Check(start.FileName==exe&&!start.UseShellExecute&&start.CreateNoWindow,t.Name+" exact system executable and private child");
                Check(start.EnvironmentVariables["PSModulePath"]==trusted,t.Name+" process-only trusted native module path");
                Check(Environment.GetEnvironmentVariable("PSModulePath")==inherited,t.Name+" parent environment unchanged");
                start.Arguments="-NoProfile -NonInteractive -Command \"$s='Synthetic-QA-only'|ConvertTo-SecureString -AsPlainText -Force; if($s.Length -ne 17){exit 7}; exit 0\"";
                using(var child=Process.Start(start)){
                    Check(child.WaitForExit(30000)&&child.ExitCode==0,t.Name+" actual child executes SecureString with normalized inherited module path");
                }
            }
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
    }
}
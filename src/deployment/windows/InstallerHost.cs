using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class InstallerEntry {
    internal static string Work;
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool SetDllDirectory(string path);
    internal static void Extract(string resource,string destination) {
        using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
        using(var output=File.Create(destination)) input.CopyTo(output);
    }
    // Installer diagnostics must never create the unconfigured application's
    // DataRoot: independent branch preparation requires that root to be absent.
    // Legacy installer logs are intentionally left untouched.
    internal static string CreateInstallerLogDirectory() {
        string logs=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MRASIM-InstallerLogs");
        Directory.CreateDirectory(logs);
        return logs;
    }
    // Child-only environment: never inherit PowerShell 7/user module discovery
    // into native Windows PowerShell 5.1. Product scripts repeat the trust guard.
    internal static ProcessStartInfo NativePowerShellStartInfo() {
        string native = Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0");
        var start = new ProcessStartInfo(Path.Combine(native,"powershell.exe")) { UseShellExecute=false, CreateNoWindow=true };
        start.EnvironmentVariables["PSModulePath"]=Path.Combine(native,"Modules");
        return start;
    }
    internal static string Quote(string value) {
        var output=new StringBuilder("\"");int slashes=0;
        foreach(char ch in value) {
            if(ch=='\\'){slashes++;continue;}
            if(ch=='"'){output.Append('\\',slashes*2+1);output.Append(ch);}
            else {output.Append('\\',slashes);output.Append(ch);}
            slashes=0;
        }
        output.Append('\\',slashes*2);output.Append('"');return output.ToString();
    }
    [STAThread] static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Work=Path.Combine(Path.GetTempPath(),"MRASIM-Install-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Work);
        try {
            Extract("engine",Path.Combine(Work,"engine.exe"));
            if(args.Length>0) {
                // Preserve existing Inno unattended/upgrade QA and administrator switches.
                // No shell is involved, and each argument is independently quoted.
                bool unattended=false;
                foreach(string arg in args) if(arg.Equals("/VERYSILENT",StringComparison.OrdinalIgnoreCase)||arg.Equals("/SILENT",StringComparison.OrdinalIgnoreCase)) unattended=true;
                if(!unattended) return 2;
                var quoted=new List<string>();foreach(string arg in args) quoted.Add(Quote(arg));
                using(var child=Process.Start(new ProcessStartInfo(Path.Combine(Work,"engine.exe"),String.Join(" ",quoted)) {UseShellExecute=true})) {child.WaitForExit();return child.ExitCode;}
            }
            Extract("ui",Path.Combine(Work,"ui.zip"));
            ZipFile.ExtractToDirectory(Path.Combine(Work,"ui.zip"),Work);
            if(!SetDllDirectory(Work))throw new InvalidOperationException("تعذر تحميل مكونات الواجهة المحلية.");
            AppDomain.CurrentDomain.AssemblyResolve+=delegate(object sender,ResolveEventArgs e) {
                string name=new AssemblyName(e.Name).Name;
                if(name!="Microsoft.Web.WebView2.Core" && name!="Microsoft.Web.WebView2.WinForms") return null;
                return Assembly.LoadFrom(Path.Combine(Work,name+".dll"));
            };
            return ShowInstaller();
        } catch(Exception ex) {
            MessageBox.Show("تعذر بدء التثبيت: "+ex.Message,"مراسيم",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;
        } finally {try{Directory.Delete(Work,true);}catch{}}
    }
    [MethodImpl(MethodImplOptions.NoInlining)] static int ShowInstaller() {
        Application.Run(new InstallerWindow());return Environment.ExitCode;
    }
}

internal static class InstallerReadiness {
    internal const string MarkerSource="bundled offline QA runtime";
    internal static bool CanForwardEngineStage(string stage,string state) {return stage!="finish"||state!="DONE";}
    internal static void RequireSafeDestination(string destination) {
        string path=Path.GetFullPath(destination);
        if(!Path.IsPathRooted(path)||path.StartsWith(@"\\")||path==Path.GetPathRoot(path))
            throw new InvalidOperationException("مسار التثبيت غير صالح.");
        for(var d=new DirectoryInfo(path);d!=null;d=d.Parent) {
            FileAttributes attr;
            try {attr=File.GetAttributes(d.FullName);}
            catch(FileNotFoundException){continue;}
            catch(DirectoryNotFoundException){continue;}
            if((attr&FileAttributes.ReparsePoint)!=0||(attr&FileAttributes.Directory)==0)
                throw new InvalidOperationException("مسار التثبيت يتضمن رابطًا أو ملفًا غير صالح.");
        }
    }
    static bool RegularFile(string path) {
        var attr=File.GetAttributes(path);
        return (attr&(FileAttributes.Directory|FileAttributes.ReparsePoint))==0;
    }
    internal static void RequireReady(string destination,string attemptId,DateTime startedUtc,int engineExit) {
        // A successful native engine exit is necessary but not sufficient: ignored postinstall
        // exceptions previously allowed false completion. Bind the actual marker to this attempt.
        try {
            if(engineExit!=0&&engineExit!=3010)throw new InvalidOperationException();
            if(String.IsNullOrEmpty(attemptId)||!Regex.IsMatch(attemptId,@"\A[0-9a-f]{32}\z")||startedUtc.Kind!=DateTimeKind.Utc)
                throw new InvalidOperationException();
            RequireSafeDestination(destination);
            string runtime=Path.Combine(destination,"runtime");
            string hostDirectory=Path.Combine(destination,"deployment","windows");
            RequireSafeDestination(runtime);RequireSafeDestination(hostDirectory);
            string marker=Path.Combine(runtime,"ready.json");
            string host=Path.Combine(hostDirectory,"MRASIM.Desktop.exe");
            if(!RegularFile(marker)||!RegularFile(host)||new FileInfo(host).Length<=0)
                throw new InvalidOperationException();
            string wire;
            using(var f=new FileStream(marker,FileMode.Open,FileAccess.Read,FileShare.Read))
            using(var reader=new StreamReader(f,new UTF8Encoding(false,true),true)) {
                if(f.Length<=0||f.Length>4096)throw new InvalidOperationException();
                wire=reader.ReadToEnd();
            }
            string[] fields={"source","installedAt","networkDownload","vcRuntimeBundled","vcInstallerExitCode","restartRequested","attemptId"};
            var actual=new JavaScriptSerializer(){MaxJsonLength=4096,RecursionLimit=4}.Deserialize<Dictionary<string,object>>(wire);
            // All values are scalar and known; duplicate property names must not be silently overwritten by the parser.
            if(actual==null||actual.Count!=fields.Length||Regex.Matches(wire,"\"[A-Za-z]+\"\\s*:").Count!=fields.Length)
                throw new InvalidOperationException();
            foreach(string key in fields)if(!actual.ContainsKey(key))throw new InvalidOperationException();
            if(!(actual["source"] is string)||(string)actual["source"]!=MarkerSource||
                !(actual["attemptId"] is string)||(string)actual["attemptId"]!=attemptId||
                !(actual["networkDownload"] is bool)||(bool)actual["networkDownload"]||
                !(actual["vcRuntimeBundled"] is bool)||!(actual["restartRequested"] is bool)||
                !(actual["installedAt"] is string))throw new InvalidOperationException();
            bool bundled=(bool)actual["vcRuntimeBundled"],restart=(bool)actual["restartRequested"];
            object vc=actual["vcInstallerExitCode"];
            if(bundled) {
                if(!(vc is int)||((int)vc!=0&&(int)vc!=1638&&(int)vc!=3010)||restart!=((int)vc==3010))
                    throw new InvalidOperationException();
            } else if(vc!=null||restart)throw new InvalidOperationException();
            DateTime stamp;
            var upper=DateTime.UtcNow.AddSeconds(5);
            if(!DateTime.TryParseExact((string)actual["installedAt"],"o",System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.RoundtripKind,out stamp)||stamp.Kind!=DateTimeKind.Utc||
                stamp<startedUtc||stamp>upper)throw new InvalidOperationException();
            DateTime written=File.GetLastWriteTimeUtc(marker);
            if(written<startedUtc||written>upper)throw new InvalidOperationException();
        } catch(Exception ex) {
            if(!(ex is InvalidOperationException||ex is ArgumentException||ex is IOException||ex is UnauthorizedAccessException||ex is System.Security.SecurityException))
                throw;
            throw new InvalidOperationException("تعذر التحقق من جاهزية التثبيت الحالي. أعد محاولة التثبيت واستخدم سجل المتطلبات المحلية لتحديد سبب الفشل.",ex);
        }
    }
}

internal sealed class InstallerWindow : Form {
    readonly WebView2 browser=new WebView2();
    readonly JavaScriptSerializer json=new JavaScriptSerializer();
    bool busy;
    string installedAttempt, currentStage, lastLog;
    DateTime installedStartedUtc;
    int installedEngineExit;
    const string Origin="https://installer.mrasim.local";
    internal InstallerWindow() {
        Text="مراسيم — التثبيت";Size=new Size(1180,840);MinimumSize=new Size(460,600);StartPosition=FormStartPosition.CenterScreen;WindowState=FormWindowState.Maximized;
        Icon=new Icon(Path.Combine(InstallerEntry.Work,"MRASIM.ico"));
        browser.Dock=DockStyle.Fill;Controls.Add(browser);
        Shown+=async delegate {await Initialize();};
        FormClosing+=delegate(object sender,FormClosingEventArgs e){if(busy)e.Cancel=true;};
    }
    async Task Initialize() {
        try {
            CoreWebView2Environment environment = null;
            bool runtimeMissing = false;
            try {environment=await CoreWebView2Environment.CreateAsync(null,Path.Combine(InstallerEntry.Work,"profile"));}
            catch(WebView2RuntimeNotFoundException) {runtimeMissing = true;}
            if(runtimeMissing) {
                // This is the signed, embedded offline redistributable, never an Internet bootstrapper.
                InstallerEntry.Extract("webview",Path.Combine(InstallerEntry.Work,"webview.exe"));
                using(var setup=Process.Start(new ProcessStartInfo(Path.Combine(InstallerEntry.Work,"webview.exe"),"/silent /install") {UseShellExecute=true})) {
                    if(!await Task.Run(delegate{return setup.WaitForExit(300000);})) throw new TimeoutException("انتهت مهلة تجهيز محرك الواجهة.");
                    if(setup.ExitCode!=0 && setup.ExitCode!=1638 && setup.ExitCode!=3010) throw new InvalidOperationException("تعذر تجهيز محرك الواجهة المحلي.");
                }
                environment=await CoreWebView2Environment.CreateAsync(null,Path.Combine(InstallerEntry.Work,"profile"));
            }
            await browser.EnsureCoreWebView2Async(environment);
            browser.CoreWebView2.Settings.AreDevToolsEnabled=false;
            browser.CoreWebView2.Settings.AreHostObjectsAllowed=false;
            browser.CoreWebView2.PermissionRequested+=delegate(object s,CoreWebView2PermissionRequestedEventArgs e){e.State=CoreWebView2PermissionState.Deny;};
            browser.CoreWebView2.NewWindowRequested+=delegate(object s,CoreWebView2NewWindowRequestedEventArgs e){e.Handled=true;};
            browser.CoreWebView2.NavigationStarting+=delegate(object s,CoreWebView2NavigationStartingEventArgs e){Uri u;e.Cancel=!Uri.TryCreate(e.Uri,UriKind.Absolute,out u)||u.GetLeftPart(UriPartial.Authority)!=Origin;};
            browser.CoreWebView2.SetVirtualHostNameToFolderMapping("installer.mrasim.local",Path.Combine(InstallerEntry.Work,"public"),CoreWebView2HostResourceAccessKind.DenyCors);
            browser.CoreWebView2.WebMessageReceived+=Receive;
#if MRASIM_QA
            browser.CoreWebView2.NavigationCompleted+=async delegate {
                string report=Environment.GetEnvironmentVariable("MRASIM_QA_INSTALL_REPORT");
                string destination=Environment.GetEnvironmentVariable("MRASIM_QA_INSTALL_DIR");
                if(String.IsNullOrEmpty(report)||String.IsNullOrEmpty(destination))return;
                try {
                    for(int i=0;i<100;i++) {
                        if(await browser.CoreWebView2.ExecuteScriptAsync("document.getElementById('install').disabled===false")=="true")break;
                        await Task.Delay(100);
                    }
                    using(var image=File.Create(report+"-before.png"))await browser.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);
                    await browser.CoreWebView2.ExecuteScriptAsync("document.getElementById('folder').value="+json.Serialize(destination)+";document.getElementById('install').click()");
                    bool complete=false;
                    for(int i=0;i<600;i++) {
                        if(await browser.CoreWebView2.ExecuteScriptAsync("document.getElementById('open').hidden===false")=="true"){complete=true;break;}
                        await Task.Delay(1000);
                    }
                    if(!complete||!File.Exists(Path.Combine(destination,"runtime","ready.json")))throw new InvalidOperationException("Native web installer did not finish a real offline installation.");
                    if(await browser.CoreWebView2.ExecuteScriptAsync("document.querySelectorAll('#install-stages [data-state=DONE]').length===9 && document.querySelectorAll('#install-files li').length>0")!="true")throw new InvalidOperationException("Real installation stages or extracted-file evidence missing.");
                    using(var image=File.Create(report+"-after.png"))await browser.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);
                    File.WriteAllText(report,"{\"nativeInstallerRendered\":true,\"realEngineInstalled\":true,\"runtimeReady\":true}",Encoding.UTF8);
                }catch(Exception ex){File.WriteAllText(report,json.Serialize(new {error=ex.Message}),Encoding.UTF8);Environment.ExitCode=1;}
                busy=false;Close();
            };
#endif
            browser.CoreWebView2.Navigate(Origin+"/setup/install.html");
        } catch(Exception ex) {MessageBox.Show(this,ex.Message,"مراسيم");Environment.ExitCode=1;Close();}
    }
    void Send(object data){browser.CoreWebView2.PostWebMessageAsJson(json.Serialize(data));}
    void ReadActivity(string path,ref long offset) {
        if(!File.Exists(path))return;
        try {
            using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) {
                if(offset>stream.Length)offset=0;
                byte[] prefix=new byte[3];int available=stream.Read(prefix,0,prefix.Length);
                Encoding encoding=available>=2 && prefix[0]==255 && prefix[1]==254 ? Encoding.Unicode :
                    available>=2 && prefix[0]==254 && prefix[1]==255 ? Encoding.BigEndianUnicode : Encoding.UTF8;
                stream.Position=offset;
                using(var reader=new StreamReader(stream,encoding,true)) {
                    string line;
                    while((line=reader.ReadLine())!=null) {
                        int marker=line.IndexOf("MRASIM_STAGE|",StringComparison.Ordinal);
                        if(marker>=0) {
                            string[] parts=line.Substring(marker).Split('|');
                            if(parts.Length>=3){
                                string stage=parts[1], state=parts[2].Trim();
                                if(InstallerReadiness.CanForwardEngineStage(stage,state)) {
                                    if(state=="RUNNING")currentStage=stage;
                                    Send(new {kind="stage",stage=stage,state=state});
                                }
                            }
                        }
                        int checkedFile=line.IndexOf("MRASIM_FILE|",StringComparison.Ordinal);
                        if(checkedFile>=0)Send(new {kind="file",file=line.Substring(checkedFile+12).Trim()});
                        int file=line.IndexOf("Dest filename:",StringComparison.OrdinalIgnoreCase);
                        if(file>=0)Send(new {kind="file",file=line.Substring(file+14).Trim()});
                    }
                    offset=stream.Position;
                }
            }
        } catch(IOException) { /* An engine flush can hold the log briefly; retry next tick. */ }
    }
    async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
        if(!e.Source.StartsWith(Origin+"/",StringComparison.Ordinal)||busy)return;
        try {
            var m=json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson);
            string command=Convert.ToString(m["command"]);
            if(command=="open") {
                if(installed==null||installedAttempt==null)throw new InvalidOperationException("لم يكتمل تثبيت جاهز في هذه المحاولة.");
                InstallerReadiness.RequireReady(installed,installedAttempt,installedStartedUtc,installedEngineExit);
                var startApp=InstallerEntry.NativePowerShellStartInfo();
                startApp.Arguments="-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "+InstallerEntry.Quote(Path.Combine(installed,"deployment","windows","Launch.ps1"));
                startApp.UseShellExecute=false;startApp.CreateNoWindow=true;Process.Start(startApp);Close();return;
            }
            if(command=="status") {
                string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"MRASIM");
                Send(new {kind="status",folder=folder,windows=Environment.OSVersion.VersionString,x64=Environment.Is64BitOperatingSystem,freeBytes=new DriveInfo(Path.GetPathRoot(folder)).AvailableFreeSpace});return;
            }
            if(command!="install")return;
            installed=null;installedAttempt=null;currentStage=null;lastLog=null;
            string destination=Path.GetFullPath(Convert.ToString(m["folder"]));
            if(!Environment.Is64BitOperatingSystem||destination.StartsWith(@"\\")||destination.IndexOfAny(new [] {'"','\r','\n'})>=0||destination==Path.GetPathRoot(destination))throw new InvalidOperationException("مسار التثبيت غير صالح أو النظام ليس x64.");
            InstallerReadiness.RequireSafeDestination(destination);
            if(new DriveInfo(Path.GetPathRoot(destination)).AvailableFreeSpace<6L*1024*1024*1024)throw new InvalidOperationException("يلزم توفير 6 جيجابايت على الأقل.");
            busy=true;
            string logs=InstallerEntry.CreateInstallerLogDirectory();
            string attempt=Guid.NewGuid().ToString("N");
            string log=Path.Combine(logs,"setup-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss")+"-"+attempt+".log");
            lastLog=log;
            DateTime startedUtc=DateTime.UtcNow;
            int engineExit;
            string preparation=Path.Combine(destination,"offline-setup.log");
            long engineOffset=0,preparationOffset=File.Exists(preparation)?new FileInfo(preparation).Length:0;
            Send(new {kind="progress",message="جارٍ تثبيت الملفات والمتطلبات المحلية. وافق على طلب صلاحية المسؤول إن ظهر."});
            var start=new ProcessStartInfo(Path.Combine(InstallerEntry.Work,"engine.exe"),"/VERYSILENT /SUPPRESSMSGBOXES /NORESTART "+InstallerEntry.Quote("/DIR="+destination)+" "+InstallerEntry.Quote("/LOG="+log)+" "+InstallerEntry.Quote("/MRASIMATTEMPT="+attempt)){UseShellExecute=true};
            using(var process=Process.Start(start)) {
                while(!process.HasExited) {
                    await Task.Delay(800);
                    ReadActivity(log,ref engineOffset);
                    ReadActivity(preparation,ref preparationOffset);
                }
                ReadActivity(log,ref engineOffset);
                ReadActivity(preparation,ref preparationOffset);
                engineExit=process.ExitCode;
                if(engineExit!=0 && engineExit!=3010)throw new InvalidOperationException("فشل التثبيت. رمز "+engineExit);
            }
            currentStage="finish";
            Send(new {kind="stage",stage="finish",state="RUNNING"});
            InstallerReadiness.RequireReady(destination,attempt,startedUtc,engineExit);
            installed=destination;installedAttempt=attempt;installedStartedUtc=startedUtc;installedEngineExit=engineExit;
            Send(new {kind="stage",stage="finish",state="DONE"});
            Send(new {kind="complete",message="اكتمل التثبيت. يمكنك فتح معالج تهيئة المؤسسة الآن.",folder=destination,log=log});
        } catch(Exception ex){
            installed=null;installedAttempt=null;
            Send(new {kind="error",message=ex.Message,stage=currentStage,log=lastLog});
        }
        finally{busy=false;}
    }
    string installed;
}

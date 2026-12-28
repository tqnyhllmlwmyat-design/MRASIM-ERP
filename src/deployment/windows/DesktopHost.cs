using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class DesktopHost : Form {
    readonly WebView2 browser = new WebView2();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 1000000 };
    readonly string root;
    readonly string appUrl;
    readonly bool management;
    bool provisioning;
    Process worker;
    string selectedSeedPath, selectedSeedToken;
    readonly Dictionary<string,StagedPublicFileExport> stagedExports = new Dictionary<string,StagedPublicFileExport>();
    readonly Dictionary<string,Tuple<string,string>> stagedSelections = new Dictionary<string,Tuple<string,string>>();
    const string SetupOrigin = "https://setup.mrasim.local";

    DesktopHost(string url, bool manage) {
        root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", ".."));
        appUrl = url;
        management = manage;
        Text = "مراسيم";
        Size = new Size(1280, 860);
        MinimumSize = new Size(420, 600);
        StartPosition = FormStartPosition.CenterScreen;
        if(url == null && !manage) WindowState = FormWindowState.Maximized;
        Icon = new Icon(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "MRASIM.ico"));
        browser.Dock = DockStyle.Fill;
        Controls.Add(browser);
        Shown += async delegate { await Initialize(); };
        FormClosing += delegate(object sender, FormClosingEventArgs e) {
            if(provisioning) {
                e.Cancel = true;
                Send(new {notice="التهيئة قيد التنفيذ. انتظر انتهاء العملية أو ظهور نتيجتها."});
            }
        };
    }
    async Task Initialize() {
        try {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string data = appUrl == null && !management ? Path.Combine(local,"MRASIM-SetupWebView") : Path.Combine(local,"MRASIM","webview");
            var environment = await CoreWebView2Environment.CreateAsync(null, data);
            await browser.EnsureCoreWebView2Async(environment);
            browser.CoreWebView2.Settings.AreDevToolsEnabled = false;
            browser.CoreWebView2.Settings.AreHostObjectsAllowed = false;
            browser.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            browser.CoreWebView2.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e) { e.State = CoreWebView2PermissionState.Deny; };
            browser.CoreWebView2.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled = true;
                Uri destination;
                if(e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out destination) &&
                    (destination.Scheme == "https" || destination.Scheme == "http"))
                    Process.Start(new ProcessStartInfo(destination.AbsoluteUri) { UseShellExecute = true });
            };
            browser.CoreWebView2.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) {
                Uri destination;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out destination)) { e.Cancel = true; return; }
                if(appUrl == null) e.Cancel = destination.GetLeftPart(UriPartial.Authority) != SetupOrigin;
                else e.Cancel = destination.GetLeftPart(UriPartial.Authority) != new Uri(appUrl).GetLeftPart(UriPartial.Authority);
            };
            if(appUrl == null) {
                browser.CoreWebView2.SetVirtualHostNameToFolderMapping("setup.mrasim.local",Path.Combine(root,"public"),CoreWebView2HostResourceAccessKind.DenyCors);
                browser.CoreWebView2.WebMessageReceived += Receive;
#if MRASIM_QA
                browser.CoreWebView2.NavigationCompleted += async delegate {
                    string report = Environment.GetEnvironmentVariable("MRASIM_QA_REPORT");
                    if(String.IsNullOrEmpty(report)) return;
                    try {
                        bool ready = false;
                        for(int i=0;i<100;i++) {
                            if(await browser.CoreWebView2.ExecuteScriptAsync("document.documentElement.dataset.nativeReady === 'true' && document.querySelectorAll('#stepper .step-item').length === 3") == "true") { ready = true; break; }
                            await Task.Delay(200);
                        }
                        if(!ready) throw new InvalidOperationException("Native status bridge did not open the wizard");
                        using(var image = File.Create(report+".png")) await browser.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,image);
                        File.WriteAllText(report,"{\"nativeWebView2\":true,\"actualStatusBridge\":true,\"wizardVisible\":true}",Encoding.UTF8);
                        Environment.ExitCode = 0;
                    } catch(Exception ex) { File.WriteAllText(report,json.Serialize(new {error=ex.Message}),Encoding.UTF8); Environment.ExitCode=1; }
                    Close();
                };
#endif
                browser.CoreWebView2.Navigate(SetupOrigin+(management ? "/setup/control.html" : "/setup/index.html"));
            } else {
                // Opening the native maintenance window is the only command exposed
                // to the loopback application. No privileged maintenance payload crosses it.
                browser.CoreWebView2.WebMessageReceived += OpenManagement;
                browser.CoreWebView2.Navigate(appUrl);
            }
        } catch(Exception) {
            MessageBox.Show(this,"تعذر فتح نافذة مراسيم. أعد تشغيل المثبت للتحقق من مكونات WebView2 المحلية.","مراسيم",MessageBoxButtons.OK,MessageBoxIcon.Error);
            Environment.ExitCode = 1;
            Close();
        }
    }
    void OpenManagement(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        Uri source;
        if(!Uri.TryCreate(e.Source,UriKind.Absolute,out source)||source.GetLeftPart(UriPartial.Authority)!="http://127.0.0.1:43789"||source.AbsolutePath!="/modular.php"||source.Query.Length!=0)return;
        try {
            var msg = json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson);
            if(msg.Count != 1 || !msg.ContainsKey("command") || !String.Equals(msg["command"] as string,"open-management",StringComparison.Ordinal)) return;
            Process.Start(new ProcessStartInfo(Application.ExecutablePath,"--manage") { UseShellExecute = false });
        } catch(Exception) {
            MessageBox.Show(this,"تعذر فتح مركز التشغيل والصيانة.","مراسيم",MessageBoxButtons.OK,MessageBoxIcon.Error);
        }
    }
    void Send(object value) { browser.CoreWebView2.PostWebMessageAsJson(json.Serialize(value)); }
    async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if(appUrl != null || !String.Equals(e.Source,SetupOrigin+(management ? "/setup/control.html" : "/setup/index.html"),StringComparison.Ordinal)) return;
        string id = "";
        try {
            var message = json.Deserialize<Dictionary<string,object>>(e.WebMessageAsJson);
            id = Convert.ToString(message["id"]);
            string command = Convert.ToString(message["command"]);
            if(id.Length > 80) throw new InvalidOperationException();
            if(management) {
                if(Array.IndexOf(new [] {"status","export","backup","extract","schedule","disable","stop","renew-branch"},command)<0) throw new InvalidOperationException();
                if(provisioning) { Send(new {id=id,ok=false,error="توجد عملية قيد التنفيذ."}); return; }
                provisioning = true;
                try { await RunBridge(id,command,message.ContainsKey("payload") ? json.Serialize(message["payload"]) : "{}"); }
                finally { provisioning = false; }
                return;
            }
            if(command == "save-stage-public") {
                if(provisioning) { Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."}); return; }
                var request=message.ContainsKey("payload") ? message["payload"] as Dictionary<string,object> : null;
                string kind=request!=null&&request.Count==1&&request.ContainsKey("kind") ? request["kind"] as string : null;
                StagedPublicFileExport item;
                if(kind==null||!stagedExports.TryGetValue(kind,out item)) throw new InvalidOperationException();
                using(var picker=new SaveFileDialog()) {
                    picker.Title="حفظ بيانات الفرع العامة الموقعة";
                    picker.Filter="MRASIM public signed evidence|*"+item.Extension;
                    picker.FileName=item.Filename;picker.DefaultExt=item.Extension.TrimStart('.');picker.AddExtension=true;
                    picker.CheckPathExists=true;picker.OverwritePrompt=false;
                    if(picker.ShowDialog(this)!=DialogResult.OK){Send(new {id=id,ok=true,data=(object)null});return;}
                    StagedPublicFileExport.WriteNewLocalFile(picker.FileName,item.Wire,item.Sha,item.Extension);
                    Send(new {id=id,ok=true,data=new {fileName=Path.GetFileName(picker.FileName),sha256=item.Sha}});
                }
                return;
            }
            if(command == "choose-stage-package") {
                if(provisioning) { Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."}); return; }
                var request = message.ContainsKey("payload") ? message["payload"] as Dictionary<string,object> : null;
                string kind = request != null && request.Count==1 && request.ContainsKey("kind") ? request["kind"] as string : null;
                string[] extensions = (kind=="credential"||kind=="acceptance") ? new[]{".credential.json",".mrasimcred",".mrasim-credential"} :
                    kind=="binding" ? new[]{".binding.json",".mrasimbinding",".mrasim-binding"} :
                    kind=="grant" ? new[]{".grant.json",".mrasimgrant",".mrasim-grant"} : kind=="topology" ? new[]{".mrasimtopology"} : kind=="lease" ? new[]{".mrasimlease"} : null;
                if(extensions==null) throw new InvalidOperationException();
                using(var picker = new OpenFileDialog()) {
                    picker.Title = "اختيار حزمة إعداد الفرع الموقعة";
                    picker.Filter = "MRASIM staged package|*"+String.Join(";*",extensions);
                    picker.Multiselect=false; picker.CheckFileExists=true; picker.CheckPathExists=true; picker.DereferenceLinks=false;
                    if(picker.ShowDialog(this)!=DialogResult.OK) { Send(new {id=id,ok=true,data=(object)null}); return; }
                    string path=Path.GetFullPath(picker.FileName),name=Path.GetFileName(path);
                    bool accepted=false; foreach(string extension in extensions) if(name.EndsWith(extension,StringComparison.OrdinalIgnoreCase)) accepted=true;
                    if(!accepted||path.StartsWith(@"\\",StringComparison.Ordinal)) throw new InvalidOperationException();
                    string token=Guid.NewGuid().ToString("N");
                    stagedSelections[kind]=Tuple.Create(path,token);
                    Send(new {id=id,ok=true,data=new {selectionToken=token,fileName=name}});
                }
                return;
            }
            if(command=="release-preflight"||command=="release-commit") {
                if(provisioning){Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."});return;}
                var payload=message.ContainsKey("payload") ? message["payload"] as Dictionary<string,object> : null;
                string[] fields=command=="release-commit"?new[]{"rootPublicKey","centralPublicKey","centralFingerprint","localIp","expectedLeaseSha256","confirmed"}:new[]{"rootPublicKey","centralPublicKey","centralFingerprint","localIp"};
                if(payload==null||payload.Count!=fields.Length)throw new InvalidOperationException();
                foreach(string field in fields)if(!payload.ContainsKey(field))throw new InvalidOperationException();
                if(command=="release-commit"&&(!(payload["confirmed"] is bool)||!(bool)payload["confirmed"]))throw new InvalidOperationException();
                provisioning=true;try{await RunBridge(id,command,json.Serialize(payload));}finally{provisioning=false;}
                return;
            }
            if(command=="activation-preflight"||command=="activation-commit"||command=="activation-status") {
                if(provisioning){Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."});return;}
                var payload=message.ContainsKey("payload") ? message["payload"] as Dictionary<string,object> : null;
                string[] fields=command=="activation-status"?new[]{"rootPublicKey","centralPublicKey","centralFingerprint"}:
                    command=="activation-commit"?new[]{"rootPublicKey","centralPublicKey","centralFingerprint","topologyToken","topologySha256","leaseToken","leaseSha256","confirmed"}:
                    new[]{"rootPublicKey","centralPublicKey","centralFingerprint","topologyToken","topologySha256","leaseToken","leaseSha256"};
                if(payload==null||payload.Count!=fields.Length)throw new InvalidOperationException();
                foreach(string field in fields)if(!payload.ContainsKey(field))throw new InvalidOperationException();
                if(command=="activation-commit"&&(!(payload["confirmed"] is bool)||!(bool)payload["confirmed"]))throw new InvalidOperationException();
                if(command!="activation-status")foreach(string kind in new[]{"topology","lease"}){
                    Tuple<string,string> selected;
                    if(!stagedSelections.TryGetValue(kind,out selected)||!String.Equals(payload[kind+"Token"] as string,selected.Item2,StringComparison.Ordinal))throw new InvalidOperationException();
                    // Both paths originate solely in the native user's own file selections.
                    payload.Remove(kind+"Token");payload[kind+"Path"]=selected.Item1;
                }
                provisioning=true;
                try{await RunBridge(id,command,json.Serialize(payload));}finally{provisioning=false;}
                return;
            }
            if(command=="staged-branch-status"||command=="credential-prepare"||command=="credential-inspect"||command=="credential-stage"||command=="binding-stage"||command=="grant-stage"||command=="physical-binding-request"||command=="acceptance-stage"||command=="acceptance-current") {
                if(provisioning) { Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."}); return; }
                var payload=message.ContainsKey("payload") ? message["payload"] as Dictionary<string,object> : null;
                string[] fields;
                string kind=null;
                if(command=="staged-branch-status"||command=="physical-binding-request") fields=new[]{"rootPublicKey"};
                else if(command=="acceptance-current") fields=new[]{"rootPublicKey","centralPublicKey","centralFingerprint"};
                else if(command=="credential-prepare") fields=new[]{"rootPublicKey","user","roleIds","grantIds","username"};
                else if(command=="credential-inspect"){kind="credential";fields=new[]{"rootPublicKey","selectionToken","packageSha256"};}
                else if(command=="credential-stage"){kind="credential";fields=new[]{"rootPublicKey","selectionToken","packageSha256","password","confirmPassword","confirmed"};}
                else if(command=="binding-stage"){kind="binding";fields=new[]{"rootPublicKey","selectionToken","packageSha256","confirmed"};}
                else{kind=command=="acceptance-stage"?"acceptance":"grant";fields=new[]{"rootPublicKey","selectionToken","packageSha256","centralPublicKey","centralFingerprint","confirmed"};}
                if(payload==null||payload.Count!=fields.Length) throw new InvalidOperationException();
                foreach(string field in fields) if(!payload.ContainsKey(field)) throw new InvalidOperationException();
                if(kind!=null){
                    Tuple<string,string> selected;
                    if(!stagedSelections.TryGetValue(kind,out selected)||!String.Equals(payload["selectionToken"] as string,selected.Item2,StringComparison.Ordinal)) throw new InvalidOperationException();
                    payload.Remove("selectionToken");payload["packagePath"]=selected.Item1;
                }
                provisioning=true;
                try { await RunBridge(id,command,json.Serialize(payload)); }
                finally { provisioning=false; if(payload.ContainsKey("password")){payload["password"]=null;payload["confirmPassword"]=null;} }
                return;
            }
            if(command == "choose-branch-seed") {
                if(provisioning) { Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."}); return; }
                using(var picker = new OpenFileDialog()) {
                    picker.Title = "اختيار حزمة إعداد الفرع الجديدة";
                    picker.Filter = "MRASIM branch seed (*.seed.json;*.mrasimseed;*.mrasim-seed)|*.seed.json;*.mrasimseed;*.mrasim-seed";
                    picker.Multiselect = false; picker.CheckFileExists = true; picker.CheckPathExists = true; picker.DereferenceLinks = false;
                    if(picker.ShowDialog(this) != DialogResult.OK) { Send(new {id=id,ok=true,data=(object)null}); return; }
                    string path = Path.GetFullPath(picker.FileName);
                    string name = Path.GetFileName(path);
                    if(path.StartsWith(@"\\",StringComparison.Ordinal) || !(name.EndsWith(".seed.json",StringComparison.OrdinalIgnoreCase) || name.EndsWith(".mrasimseed",StringComparison.OrdinalIgnoreCase) || name.EndsWith(".mrasim-seed",StringComparison.OrdinalIgnoreCase)))
                        throw new InvalidOperationException();
                    selectedSeedPath = path; selectedSeedToken = Guid.NewGuid().ToString("N");
                    Send(new {id=id,ok=true,data=new {selectionToken=selectedSeedToken,fileName=name}});
                }
                return;
            }
            if(command == "preflight-branch-seed" || command == "import-branch-seed") {
                if(provisioning) { Send(new {id=id,ok=false,error="توجد عملية إعداد قيد التنفيذ."}); return; }
                var payload = message.ContainsKey("payload") ? message["payload"] as Dictionary<string,object> : null;
                bool importing = command == "import-branch-seed";
                string[] fields = importing ? new[]{"selectionToken","rootPublicKey","rootFingerprint","seedSha256","confirmed"} : new[]{"selectionToken","rootPublicKey","rootFingerprint","seedSha256"};
                if(payload == null || payload.Count != fields.Length || String.IsNullOrEmpty(selectedSeedPath) || String.IsNullOrEmpty(selectedSeedToken)) throw new InvalidOperationException();
                foreach(string field in fields) if(!payload.ContainsKey(field)) throw new InvalidOperationException();
                if(!String.Equals(payload["selectionToken"] as string,selectedSeedToken,StringComparison.Ordinal) ||
                   !(payload["rootPublicKey"] is string) || !(payload["rootFingerprint"] is string) || !(payload["seedSha256"] is string) ||
                   importing && (!(payload["confirmed"] is bool) || !(bool)payload["confirmed"])) throw new InvalidOperationException();
                // The page cannot supply a path: only the host's own current selection is passed.
                payload.Remove("selectionToken"); payload["seedPath"] = selectedSeedPath;
                provisioning = true;
                try { await RunBridge(id,command,json.Serialize(payload)); }
                finally { provisioning = false; }
                return;
            }
            if(command == "open") {
                if(provisioning) { Send(new {id=id,ok=false,error="التهيئة قيد التنفيذ."}); return; }
                // The URL comes only from the installed configuration, never from web content.
                var startup = NativePowerShellStartInfo();
                startup.Arguments = "-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \""+Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Launch.ps1")+"\"";
                startup.UseShellExecute = false;
                startup.CreateNoWindow = true;
                Process.Start(startup);
                Send(new { id = id, ok = true });
                Close();
                return;
            }
            if(command != "status" && command != "provision" && command != "prepare-branch") throw new InvalidOperationException();
            if(provisioning) { Send(new {id=id,ok=false,error="التهيئة قيد التنفيذ."}); return; }
            if(command != "status") provisioning = true;
            try { await RunBridge(id,command,message.ContainsKey("payload") ? json.Serialize(message["payload"]) : "{}"); }
            finally { if(command != "status") provisioning = false; }
        } catch(Exception) { Send(new {id=id,ok=false,error="تعذر إتمام طلب التهيئة. أعد المحاولة."}); }
    }
    void CacheStageExport(string command,object result) {
        string kind=null,wireField=null,shaField=null,nameField=null,extension=null;
        if(command=="physical-binding-request"){kind="binding-request";wireField="wire";shaField="sha256";nameField="filename";extension=".mrasimbindrequest";}
        else if(command=="binding-stage"){kind="binding-proof";wireField="proofWire";shaField="proofSha256";nameField="proofFilename";extension=".mrasimbindproof";}
        else if(command=="acceptance-stage"||command=="acceptance-current"){kind="acceptance";wireField="receiptWire";shaField="receiptSha256";nameField="receiptFilename";extension=".mrasimaccept";}
        else return;
        var data=result as Dictionary<string,object>;
        if(data==null) throw new InvalidOperationException();
        if(command=="acceptance-current"&&data.ContainsKey("state")&&Convert.ToString(data["state"])=="NO_ACCEPTANCE"){stagedExports.Remove(kind);return;}
        if(!data.ContainsKey(wireField)||!data.ContainsKey(shaField)||!data.ContainsKey(nameField))throw new InvalidOperationException();
        stagedExports[kind]=new StagedPublicFileExport(data[wireField] as string,data[shaField] as string,data[nameField] as string,extension);
        // Public wire remains in the native host until the user chooses a save location.
        data.Remove(wireField);
    }
    // Child-only environment: never inherit PowerShell 7/user module discovery
    // into native Windows PowerShell 5.1. Product scripts repeat the trust guard.
    internal static ProcessStartInfo NativePowerShellStartInfo() {
        string native = Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0");
        var start = new ProcessStartInfo(Path.Combine(native,"powershell.exe")) { UseShellExecute=false, CreateNoWindow=true };
        start.EnvironmentVariables["PSModulePath"]=Path.Combine(native,"Modules");
        return start;
    }
    async Task RunBridge(string id,string command,string payload) {
        var start = NativePowerShellStartInfo();
        start.Arguments = "-NoProfile -STA -ExecutionPolicy RemoteSigned -File \""+Path.Combine(AppDomain.CurrentDomain.BaseDirectory,management ? "Management-Bridge.ps1" : "Setup-Bridge.ps1")+"\" -Action "+command;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardInput = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        start.StandardOutputEncoding = Encoding.UTF8;
        start.StandardErrorEncoding = Encoding.UTF8;
        using(worker = Process.Start(start)) {
            Task<string> errors = worker.StandardError.ReadToEndAsync();
            // UTF-8 bytes through stdin; passwords never enter the process command line or logs.
            byte[] bytes = Encoding.UTF8.GetBytes(payload);
            await worker.StandardInput.BaseStream.WriteAsync(bytes,0,bytes.Length);
            worker.StandardInput.BaseStream.Flush();
            worker.StandardInput.BaseStream.Close();
            Array.Clear(bytes,0,bytes.Length);
            bool completed = false;
            object result = null;
            string failure = null;
            string line;
            while(true) {
                var nextLine = worker.StandardOutput.ReadLineAsync();
                if(await Task.WhenAny(nextLine,Task.Delay(600000)) != nextLine) {
                    worker.Kill();
                    throw new TimeoutException();
                }
                line = await nextLine;
                if(line == null) break;
                Dictionary<string,object> value;
                try { value = json.Deserialize<Dictionary<string,object>>(line); } catch { continue; }
                object kind;
                if(value == null || !value.TryGetValue("kind",out kind)) continue;
                if(Convert.ToString(kind) == "progress") Send(new {id=id,progress=Convert.ToString(value["message"]),stage=value.ContainsKey("stage")?Convert.ToString(value["stage"]):""});
                else if(Convert.ToString(kind) == "result") { result = value["data"]; completed = true; break; }
                else if(Convert.ToString(kind) == "error") { failure = Convert.ToString(value["message"]); completed = true; break; }
            }
            bool exited = await Task.Run(delegate { return worker.WaitForExit(15000); });
            if(!exited) { worker.Kill(); throw new InvalidOperationException(); }
            if(errors.IsCompleted) await errors;
            if(!completed || worker.ExitCode != 0 && failure == null) Send(new {id=id,ok=false,error="توقفت عملية التهيئة. أعد المحاولة لاستكمالها."});
            else if(failure != null) Send(new {id=id,ok=false,error=failure});
            else { CacheStageExport(command,result); Send(new {id=id,ok=true,data=result}); }
        }
    }
    [STAThread] static int Main(string[] args) {
        foreach(string key in new [] {"MRASIM_DB_PASSWORD","MYSQL_PWD","MRASIM_APP_KEY","GITHUB_TOKEN","GH_TOKEN","MRASIM_GITHUB_TOKEN"})
            Environment.SetEnvironmentVariable(key,null);
        if(args.Length == 1 && args[0] == "--launch") {
            var startup = NativePowerShellStartInfo();
            startup.Arguments = "-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \"" + Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Launch.ps1") + "\"";
            startup.UseShellExecute = false;
            startup.CreateNoWindow = true;
            Process.Start(startup);
            return 0;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string url = null;
        bool manage = args.Length == 1 && args[0] == "--manage";
        if(args.Length == 2 && args[0] == "--app") {
            Uri address;
            if(!Uri.TryCreate(args[1],UriKind.Absolute,out address) ||
                !(address.Scheme == "https" || address.Scheme == "http" && address.Host == "127.0.0.1" && address.Port == 43789)) return 2;
            url = address.AbsoluteUri;
        } else if(args.Length != 0 && !manage) return 2;
        Application.Run(new DesktopHost(url,manage));
        return Environment.ExitCode;
    }
}

// Native public-file export: digest exact bytes before creation; no overwrite, no network path.
internal sealed class StagedPublicFileExport {
    public readonly string Wire,Sha,Filename,Extension;
    public StagedPublicFileExport(string wire,string sha,string filename,string extension) {
        VerifyBytes(wire,sha);
        if(String.IsNullOrEmpty(filename)||filename!=Path.GetFileName(filename)||filename.IndexOfAny(Path.GetInvalidFileNameChars())>=0||
           !filename.EndsWith(extension,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();
        Wire=wire;Sha=sha;Filename=filename;Extension=extension;
    }
    static byte[] VerifyBytes(string wire,string sha) {
        if(String.IsNullOrEmpty(wire)||String.IsNullOrEmpty(sha)||sha.Length!=64)throw new InvalidOperationException();
        byte[] bytes=new UTF8Encoding(false,true).GetBytes(wire);
        if(bytes.Length>131072)throw new InvalidOperationException();
        string actual;
        using(var hash=SHA256.Create()) actual=BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
        if(!String.Equals(actual,sha,StringComparison.Ordinal))throw new InvalidOperationException();
        return bytes;
    }
    internal static void WriteNewLocalFile(string path,string wire,string sha,string extension) {
        if(extension!=".mrasimbindrequest"&&extension!=".mrasimbindproof"&&extension!=".mrasimaccept")throw new InvalidOperationException();
        byte[] bytes=VerifyBytes(wire,sha);
        string full=Path.GetFullPath(path),root=Path.GetPathRoot(full);
        if(String.IsNullOrEmpty(root)||full.StartsWith(@"\\",StringComparison.Ordinal)||full.Substring(root.Length).Contains(":")||
            !full.EndsWith(extension,StringComparison.OrdinalIgnoreCase)||new DriveInfo(root).DriveType==DriveType.Network)
            throw new InvalidOperationException();
        var dir=new DirectoryInfo(Path.GetDirectoryName(full));
        for(var at=dir;at!=null;at=at.Parent)
            if(!at.Exists||(at.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException();
        using(var output=new FileStream(full,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
            output.Write(bytes,0,bytes.Length);output.Flush(true);
        }
    }
}

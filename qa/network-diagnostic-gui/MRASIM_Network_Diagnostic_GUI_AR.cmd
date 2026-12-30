@echo off
setlocal DisableDelayedExpansion
set "MRASIM_NET_SELF=%~f0"
set "MRASIM_PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if exist "%SystemRoot%\Sysnative\WindowsPowerShell\v1.0\powershell.exe" set "MRASIM_PS=%SystemRoot%\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
start "" "%MRASIM_PS%" -NoLogo -NoProfile -STA -WindowStyle Hidden -Command "try{$a=[IO.File]::ReadAllLines($env:MRASIM_NET_SELF,[Text.Encoding]::UTF8);$g=[Array]::IndexOf($a,'#==GUI==#');$w=[Array]::IndexOf($a,'#==WORKER==#');if($g -lt 0 -or $w -le $g){throw 'Missing diagnostic payload'};& ([ScriptBlock]::Create(($a[($g+1)..($w-1)] -join [Environment]::NewLine)))}catch{Add-Type -AssemblyName System.Windows.Forms;[void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'MRASIM')}"
exit /b
#==GUI==#
param([string]$Context64='', [string]$Self64='')
$ErrorActionPreference='Stop'
function B64([string]$s){[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s))}
function U64([string]$s){[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($s))}
function Admin {
    ([Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
if(!$Self64){$Self64=B64 $env:MRASIM_NET_SELF}
$self=U64 $Self64
if(!$Context64){
    $ctx=@{desktop=[Environment]::GetFolderPath('DesktopDirectory');local=$env:LOCALAPPDATA;sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value}
    $Context64=B64 ($ctx|ConvertTo-Json -Compress)
}
if(!(Admin)){
    $loader=@'
$f=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__SELF__'))
$a=[IO.File]::ReadAllLines($f,[Text.Encoding]::UTF8)
$g=[Array]::IndexOf($a,'#==GUI==#')
$w=[Array]::IndexOf($a,'#==WORKER==#')
try{& ([ScriptBlock]::Create(($a[($g+1)..($w-1)] -join [Environment]::NewLine))) -Context64 '__CTX__' -Self64 '__SELF__'}catch{Add-Type -AssemblyName System.Windows.Forms;[Windows.Forms.MessageBox]::Show($_.Exception.Message,'MRASIM')}
'@
    $loader=$loader.Replace('__SELF__',$Self64).Replace('__CTX__',$Context64)
    $enc=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($loader))
    try{Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoLogo','-NoProfile','-STA','-WindowStyle','Hidden','-EncodedCommand',$enc) -Verb RunAs;return}
    catch{[void][Windows.Forms.MessageBox]::Show('لم يتم منح صلاحية المسؤول. أعد تشغيل الملف ووافق على طلب Windows.','مراسيم',[Windows.Forms.MessageBoxButtons]::OK,[Windows.Forms.MessageBoxIcon]::Warning);return}
}
$ctx=U64 $Context64|ConvertFrom-Json
$desktop=[string]$ctx.desktop
if(!$desktop -or !(Test-Path -LiteralPath $desktop -PathType Container)){[void][Windows.Forms.MessageBox]::Show('تعذر العثور على سطح المكتب الخاص بالمستخدم الأصلي.','مراسيم');return}
$source=[IO.File]::ReadAllLines($self,[Text.Encoding]::UTF8)
$wi=[Array]::IndexOf($source,'#==WORKER==#')
if($wi -lt 0){throw 'Missing diagnostics payload'}
$worker=($source[($wi+1)..($source.Length-1)] -join [Environment]::NewLine)
$font=New-Object Drawing.Font('Segoe UI',11)
$bold=New-Object Drawing.Font('Segoe UI',16,[Drawing.FontStyle]::Bold)
$small=New-Object Drawing.Font('Segoe UI',10)
$navy=[Drawing.Color]::FromArgb(21,44,60)
$teal=[Drawing.Color]::FromArgb(0,110,112)
$white=[Drawing.Color]::White
$bg=[Drawing.Color]::FromArgb(245,248,250)
function NewForm([string]$title,[int]$height){
    $f=New-Object Windows.Forms.Form
    $f.Text=$title;$f.StartPosition='CenterScreen';$f.ClientSize=New-Object Drawing.Size(650,$height)
    $f.FormBorderStyle='FixedDialog';$f.MaximizeBox=$false;$f.MinimizeBox=$false;$f.BackColor=$bg
    $f.Font=$font;$f.RightToLeft='Yes';$f.AutoScaleMode='Dpi'
    return $f
}
function Label($parent,[string]$t,[int]$x,[int]$y,[int]$w,[int]$h,$fnt=$font){
    $l=New-Object Windows.Forms.Label;$l.Text=$t;$l.Location=New-Object Drawing.Point($x,$y);$l.Size=New-Object Drawing.Size($w,$h)
    $l.Font=$fnt;$l.ForeColor=$navy;$l.TextAlign='MiddleRight';$parent.Controls.Add($l);return $l
}
function Btn($parent,[string]$t,[int]$x,[int]$y,[int]$w,[int]$h){
    $b=New-Object Windows.Forms.Button;$b.Text=$t;$b.Location=New-Object Drawing.Point($x,$y);$b.Size=New-Object Drawing.Size($w,$h)
    $b.FlatStyle='Flat';$b.FlatAppearance.BorderSize=0;$b.BackColor=$teal;$b.ForeColor=$white
    $parent.Controls.Add($b);return $b
}
$nameForm=NewForm 'مراسيم | تشخيص الشبكة والمنافذ' 340
[void](Label $nameForm 'تشخيص الشبكة والمنافذ' 25 20 600 48 $bold)
[void](Label $nameForm 'أدخل اسم الشخص الذي يتم فحص جهازه. سيظهر الاسم في التقرير وعلى اسم الملف.' 25 75 600 56)
[void](Label $nameForm 'اسم الشخص' 25 136 600 28)
$nameBox=New-Object Windows.Forms.TextBox;$nameBox.Location=New-Object Drawing.Point(25,173);$nameBox.Size=New-Object Drawing.Size(600,32);$nameBox.MaxLength=60;$nameBox.Font=$font;$nameForm.Controls.Add($nameBox)
$compare=New-Object Windows.Forms.CheckBox;$compare.Text='اختياري: ألتقط مقارنة ثانية بعد تغيير الاتصال يدويًا';$compare.Location=New-Object Drawing.Point(25,222);$compare.Size=New-Object Drawing.Size(600,28);$compare.Font=$small;$nameForm.Controls.Add($compare)
$start=Btn $nameForm 'متابعة الفحص' 420 272 205 45
$cancel=Btn $nameForm 'إلغاء' 25 272 120 45;$cancel.BackColor=[Drawing.Color]::SlateGray
$script:person='';$script:compareWanted=$false
$start.Add_Click({
    $n=$nameBox.Text.Trim()
    if(!$n){[void][Windows.Forms.MessageBox]::Show($nameForm,'يرجى إدخال الاسم أولًا.','مراسيم');return}
    $script:person=$n;$script:compareWanted=$compare.Checked
    $nameForm.DialogResult='OK';$nameForm.Close()
})
$cancel.Add_Click({$nameForm.DialogResult='Cancel';$nameForm.Close()})
$nameForm.AcceptButton=$start;$nameForm.CancelButton=$cancel
if($nameForm.ShowDialog() -ne 'OK'){return}
$nameForm.Dispose()
$safe=$script:person
foreach($ch in [IO.Path]::GetInvalidFileNameChars()){$safe=$safe.Replace([string]$ch,'_')}
$safe=$safe.Trim().TrimEnd('.')
if(!$safe){$safe='User'}
if($safe.Length -gt 60){$safe=$safe.Substring(0,60)}
$filename='MRASIM_Network_'+$safe+'_'+(Get-Date -Format 'yyyyMMdd_HHmmss')+'_'+([Guid]::NewGuid().ToString('N').Substring(0,6))+'.txt'
$final=Join-Path $desktop $filename
$work=Join-Path $env:TEMP ('MRASIM_Network_GUI_'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($work)
$workerFile=Join-Path $work 'worker.ps1'
[IO.File]::WriteAllText($workerFile,$worker,[Text.UTF8Encoding]::new($true))
$form=NewForm 'مراسيم | جاري فحص الجهاز' 385
[void](Label $form 'جاري تشخيص الشبكة والمنافذ' 25 16 600 48 $bold)
[void](Label $form ('اسم الشخص: '+$script:person) 25 67 600 32)
$network=Label $form 'حالة الشبكة: جاري التحقق...' 25 107 600 45
$network.BackColor=[Drawing.Color]::FromArgb(227,239,240)
$stage=Label $form 'جاري التحضير...' 25 170 600 54
$progress=New-Object Windows.Forms.ProgressBar;$progress.Location=New-Object Drawing.Point(25,231);$progress.Size=New-Object Drawing.Size(600,26);$progress.Minimum=0;$progress.Maximum=100;$form.Controls.Add($progress)
$pct=Label $form '0%' 25 264 600 30 $small
[void](Label $form 'لا تغلق الجهاز أثناء الفحص. لا يتم تعديل الشبكة أو إعدادات Windows.' 25 305 600 50 $small)
$script:process=$null;$script:phaseNumber=1;$script:reportPart='';$script:progressPath='';$script:errorPath='';$script:closing=$false;$script:done=$false
$stageNames=@('بطاقات الشبكة وحالة الاتصال','عناوين IPv4 وIPv6 وإعدادات DHCP','المسارات وDNS وخدمات الشبكة','جميع المنافذ والعمليات المحلية','منافذ مراسيم وفحص الاتصال المحلي','المنافذ المحجوزة وقواعد الحماية','الأوامر البديلة ipconfig وnetstat','ملفات تهيئة مراسيم وسجلات الشبكة','إعداد ملخص التقرير')
function NetworkStatus{
    try{
        $active=@()
        foreach($nic in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()){
            if($nic.OperationalStatus -ne 'Up' -or $nic.NetworkInterfaceType -eq 'Loopback'){continue}
            foreach($ua in $nic.GetIPProperties().UnicastAddresses){
                if($ua.Address.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork -and $ua.Address.ToString() -notmatch '^(127\.|169\.254\.|0\.)'){$active+=$ua.Address.ToString()}
            }
        }
        if($active.Count){$network.Text='متصل بشبكة محلية: '+(($active|Sort-Object -Unique|Select-Object -First 4)-join ' ، ');$network.ForeColor=[Drawing.Color]::DarkGreen}
        elseif([Net.NetworkInformation.NetworkInterface]::GetIsNetworkAvailable()){$network.Text='بطاقة شبكة نشطة، لكن لم يُعثر على IPv4 صالح';$network.ForeColor=[Drawing.Color]::DarkOrange}
        else{$network.Text='لا يوجد اتصال شبكة محلية نشط';$network.ForeColor=[Drawing.Color]::Firebrick}
    }catch{$network.Text='تعذر تحديد حالة الشبكة حاليًا'}
}
function LaunchSnapshot{
    $script:reportPart=Join-Path $work ('part'+$script:phaseNumber+'.txt')
    $script:progressPath=Join-Path $work ('progress'+$script:phaseNumber+'.txt')
    $script:errorPath=Join-Path $work ('error'+$script:phaseNumber+'.txt')
    $out=Join-Path $work ('out'+$script:phaseNumber+'.txt')
    $phase=if($script:phaseNumber -eq 1){'INITIAL'}else{'AFTER_MANUAL_NETWORK_CHANGE'}
    $loader=@'
function D([string]$s){[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($s))}
try{
    $body=[IO.File]::ReadAllText((D '__WORKER__'),[Text.Encoding]::UTF8)
    & ([ScriptBlock]::Create($body)) -Context64 '__CTX__' -ReportFile (D '__REPORT__') -ProgressFile (D '__PROGRESS__') -PersonName (D '__PERSON__') -Phase '__PHASE__'
    exit 0
}catch{[Console]::Error.WriteLine($_.Exception.Message);exit 1}
'@
    $loader=$loader.Replace('__WORKER__',(B64 $workerFile)).Replace('__CTX__',$Context64).Replace('__REPORT__',(B64 $script:reportPart)).Replace('__PROGRESS__',(B64 $script:progressPath)).Replace('__PERSON__',(B64 $script:person)).Replace('__PHASE__',$phase)
    $enc=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($loader))
    $progress.Value=0;$pct.Text='0%';$stage.Text='جاري بدء الفحص...'
    $script:process=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoLogo','-NoProfile','-WindowStyle','Hidden','-EncodedCommand',$enc) -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $script:errorPath -PassThru
    try{[void]$script:process.Handle}catch{}
}
function Finish([string]$status,[bool]$success){
    $timer.Stop();$script:closing=$true;$script:done=$true
    if($success){
        $progress.Value=100;$pct.Text='100%';$stage.Text='اكتمل الفحص وتم حفظ التقرير.'
        [void][Windows.Forms.MessageBox]::Show($form,("تم الانتهاء من الفحص بنجاح.`r`n`r`nاسم الملف:`r`n"+$filename+"`r`n`r`nالمسار الكامل:`r`n"+$final),'مراسيم | اكتمل الفحص',[Windows.Forms.MessageBoxButtons]::OK,[Windows.Forms.MessageBoxIcon]::Information)
    }else{
        [void][Windows.Forms.MessageBox]::Show($form,$status,'مراسيم | تعذر اكتمال الفحص',[Windows.Forms.MessageBoxButtons]::OK,[Windows.Forms.MessageBoxIcon]::Warning)
    }
    $form.Close()
}
$timer=New-Object Windows.Forms.Timer;$timer.Interval=400
$timer.Add_Tick({
    NetworkStatus
    if(!$script:process){return}
    if(Test-Path -LiteralPath $script:progressPath){
        try{
            $p=[IO.File]::ReadAllText($script:progressPath)
            if($p -match '^(0[1-9]) '){$n=[int]$Matches[1];$stage.Text=('المرحلة '+$n+' من 9: '+$stageNames[$n-1]);$progress.Value=[Math]::Min(95,[int](($n-1)*100/9)+5);$pct.Text=([string]$progress.Value+'%')}
        }catch{}
    }
    if(!$script:process.HasExited){return}
    $timer.Stop()
    try{
        $first=$script:phaseNumber -eq 1
        # DONE is written only after closing the complete UTF-8 report.
        # A missing Process.ExitCode must not discard a verified completed report.
        try{$script:process.WaitForExit()}catch{}
        $exitCode=$null
        try{$exitCode=$script:process.ExitCode}catch{}
        $doneMarker=if(Test-Path -LiteralPath $script:progressPath -PathType Leaf){[IO.File]::ReadAllText($script:progressPath).Trim()}else{''}
        $verified=$false
        if($doneMarker -eq 'DONE' -and (Test-Path -LiteralPath $script:reportPart -PathType Leaf)){
            $reportBytes=[IO.File]::ReadAllBytes($script:reportPart)
            $reportText=[IO.File]::ReadAllText($script:reportPart)
            $verified=($reportBytes.Length -gt 500 -and $reportBytes[0] -eq 239 -and $reportBytes[1] -eq 187 -and $reportBytes[2] -eq 191 -and $reportText.Contains('Person: '+$script:person) -and $reportText.Contains('===== 09 Summary ====='))
        }
        if(!$verified){
            $codeText=if($null -eq $exitCode){'unknown'}else{[string]$exitCode}
            Finish ('لم يكتمل التقرير أو تعذر التحقق منه. رمز خروج الفحص: '+$codeText+$(if(Test-Path -LiteralPath $final){' | التقرير الأول محفوظ: '+$final}else{''})) $false;return
        }
        if($first){[IO.File]::Copy($script:reportPart,$final,$false)}
        else{[IO.File]::AppendAllText($final,("`r`n`r`n===== COMPARISON SNAPSHOT =====`r`n"+[IO.File]::ReadAllText($script:reportPart)),[Text.UTF8Encoding]::new($false))}
        if($first -and $script:compareWanted){
            $choice=[Windows.Forms.MessageBox]::Show($form,'حُفظ الفحص الأول. افصل اتصال Wi-Fi أو Ethernet يدويًا، أو أعد توصيله، ثم اضغط «نعم» لالتقاط الحالة الثانية. اضغط «لا» للاكتفاء بالتقرير الحالي. لا تفصل الاتصال إذا كنت تتحكم بالجهاز عن بُعد.','مراسيم | مقارنة اختيارية',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Question)
            if($choice -eq 'Yes'){$script:phaseNumber=2;LaunchSnapshot;$timer.Start();return}
        }
        Finish '' $true
    }catch{Finish ('تعذر حفظ التقرير: '+$_.Exception.Message) $false}
})
$form.Add_FormClosing({param($sender,$e) if(!$script:closing -and $script:process -and !$script:process.HasExited){$e.Cancel=$true}})
$form.Add_Shown({try{NetworkStatus;LaunchSnapshot;$timer.Start()}catch{Finish $_.Exception.Message $false}})
try{[void]$form.ShowDialog()}finally{$timer.Stop();$timer.Dispose();$form.Dispose();try{[IO.Directory]::Delete($work,$true)}catch{}}
#==WORKER==#
param([string]$Context64='', [string]$ReportFile='', [string]$ProgressFile='', [string]$PersonName='', [string]$Phase='INITIAL')
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
function IsAdmin {
    $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
    ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function B64([string]$s){[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s))}
if(!$Context64){
    $context=@{desktop=[Environment]::GetFolderPath('DesktopDirectory');local=$env:LOCALAPPDATA;sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value}
    $Context64=B64 ($context|ConvertTo-Json -Compress)
    if(!(IsAdmin)){
        $path64=B64 $env:MRASIM_NET_SELF
        $loader=@'
$f=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__PATH__'))
$a=[IO.File]::ReadAllLines($f)
$i=[Array]::IndexOf($a,'#==MRASIM_NETWORK_PAYLOAD==#')
if($i -lt 0){throw 'Missing payload'}
try{& ([ScriptBlock]::Create(($a[($i+1)..($a.Length-1)] -join [Environment]::NewLine))) -Context64 '__CTX__'}catch{Write-Host $_.Exception.Message -ForegroundColor Red}
Read-Host 'Press Enter to close'
'@
        $loader=$loader.Replace('__PATH__',$path64).Replace('__CTX__',$Context64)
        $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($loader))
        try{Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoLogo','-NoProfile','-EncodedCommand',$encoded) -Verb RunAs -Wait;return}
        catch{Write-Host 'Administrator permission not granted; collecting limited evidence.' -ForegroundColor Yellow}
    }
}
$context=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Context64))|ConvertFrom-Json
$lines=New-Object 'System.Collections.Generic.List[string]'
function Log([string]$s=''){$lines.Add($s)}
function Section([string]$s){if($ProgressFile){try{[IO.File]::WriteAllText($ProgressFile,$s,[Text.UTF8Encoding]::new($false))}catch{}};Write-Host ('>> '+$s) -ForegroundColor Cyan;Log '';Log ('===== '+$s+' =====')}
function Check([string]$n,[scriptblock]$b){try{& $b}catch{Log ('FAILED '+$n+': '+$_.Exception.Message)}}
function Rows($items){
    $arr=@($items)
    if($arr.Count -eq 0){Log '(none)';return}
    Log (($arr|Format-Table -AutoSize|Out-String -Width 250).TrimEnd())
}
function Raw([string]$exe,[string]$argumentText){
    $si=New-Object System.Diagnostics.ProcessStartInfo
    $si.FileName=Join-Path $env:SystemRoot ('System32\'+$exe)
    $si.Arguments=$argumentText
    $si.UseShellExecute=$false;$si.CreateNoWindow=$true
    $si.RedirectStandardOutput=$true;$si.RedirectStandardError=$true
    try{$encoding=[Text.Encoding]::GetEncoding([Globalization.CultureInfo]::CurrentCulture.TextInfo.OEMCodePage);$si.StandardOutputEncoding=$encoding;$si.StandardErrorEncoding=$encoding}catch{}
    $p=[Diagnostics.Process]::Start($si)
    try{
        $o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync()
        if(!$p.WaitForExit(12000)){try{$p.Kill()}catch{};Log ('TIMEOUT '+$exe+' '+$argumentText);return}
        Log ('COMMAND '+$exe+' '+$argumentText+' | exit='+$p.ExitCode)
        if($exe -eq 'netstat.exe'){
            foreach($line in ($o.Result -split '\r?\n')){if($line -match '^\s*(TCP|UDP)\s+\S+\s+(0\.0\.0\.0:0|\[::\]:0|\*:\*)\s' -or $line -match '^\s*(TCP|UDP)\s+\S+:(43306|43900|43789|43790|43791)\s'){Log $line}}
        }else{Log $o.Result}
        if($e.Result){Log $e.Result}
    }finally{$p.Dispose()}
}
function IPv4Class([string]$s){
    $a=$null
    if(![Net.IPAddress]::TryParse($s,[ref]$a) -or $a.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork){return 'NOT_IPV4'}
    $b=$a.GetAddressBytes()
    if($b[0] -eq 127){return 'LOOPBACK'}
    if($b[0] -eq 169 -and $b[1] -eq 254){return 'APIPA_NO_DHCP_POSSIBLE'}
    if($b[0] -eq 0 -or $b[0] -ge 224){return 'NOT_UNICAST'}
    if($b[0] -eq 10 -or ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) -or ($b[0] -eq 192 -and $b[1] -eq 168)){return 'PRIVATE_LAN'}
    return 'OTHER_UNICAST'
}
function TcpProbe([string]$address,[int]$port){
    $c=New-Object Net.Sockets.TcpClient
    try{
        $task=$c.ConnectAsync($address,$port)
        if(!$task.Wait(900)){return 'TIMEOUT'}
        if($c.Connected){return 'CONNECTED'}
        return 'NOT_CONNECTED'
    }catch{return ('FAILED: '+$_.Exception.GetBaseException().Message)}finally{$c.Close()}
}
function ProcName([int]$procId){
    try{(Get-Process -Id $procId -ErrorAction Stop).ProcessName}catch{'UNKNOWN_OR_EXITED'}
}
$targetPorts=@(43306,43900,43789,43790,43791)
$ips=@();$candidates=@();$tcp=@();$udp=@();$tcpKnown=$false;$udpKnown=$false
Write-Host 'MRASIM | READ-ONLY NETWORK AND PORT DIAGNOSTIC' -ForegroundColor Green
Log 'MRASIM NETWORK AND PORT DIAGNOSTIC GUI v2.0'
Log ('Person: '+$PersonName)
Log ('Snapshot: '+$Phase)
Log ('Collected: '+(Get-Date).ToString('o'))
Log ('Administrator: '+(IsAdmin)+' | PowerShell: '+$PSVersionTable.PSVersion)
Log ('Original user equals current user: '+($context.sid -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value))
Log 'Read-only. No settings changed, no network reset, no port opening, no internet request.'
Section '01 Adapters and connection profiles'
Check 'net adapters' {Rows (Get-NetAdapter -IncludeHidden|Select-Object Name,InterfaceIndex,Status,InterfaceDescription,LinkSpeed)}
Check 'profiles' {Rows (Get-NetConnectionProfile|Select-Object InterfaceAlias,InterfaceIndex,NetworkCategory,IPv4Connectivity,IPv6Connectivity)}
Check 'legacy adapters' {Rows (Get-CimInstance Win32_NetworkAdapter|Where-Object {$null -ne $_.NetConnectionStatus -or $_.PhysicalAdapter}|Select-Object NetConnectionID,InterfaceIndex,NetConnectionStatus,NetEnabled,PhysicalAdapter,Name)}
Check 'network hardware status' {Rows (Get-CimInstance Win32_NetworkAdapter|Where-Object {$_.PhysicalAdapter}|Select-Object Name,NetEnabled,NetConnectionStatus,ConfigManagerErrorCode,ServiceName)}
Check 'Wi-Fi' {Raw 'netsh.exe' 'wlan show interfaces'}
Section '02 IPv4 and IPv6 (locale-independent)'
Check 'IP API' {
    $script:ips=@(Get-NetIPAddress -AddressFamily IPv4)
    Rows ($script:ips|Select-Object InterfaceAlias,InterfaceIndex,IPAddress,PrefixLength,AddressState,SkipAsSource,PrefixOrigin,SuffixOrigin)
}
Check 'IPv6' {Rows (Get-NetIPAddress -AddressFamily IPv6|Select-Object InterfaceAlias,IPAddress,AddressState,PrefixLength)}
Check 'configuration' {Rows (Get-NetIPConfiguration|Select-Object InterfaceAlias,InterfaceIndex,@{n='IPv4';e={$_.IPv4Address.IPAddress -join ','}},@{n='Gateway';e={$_.IPv4DefaultGateway.NextHop -join ','}})}
Check 'DHCP and WMI' {Rows (Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True'|Select-Object Description,InterfaceIndex,DHCPEnabled,@{n='IP';e={$_.IPAddress -join ','}},@{n='Gateway';e={$_.DefaultIPGateway -join ','}},DHCPServer)}
Check '.NET fallback' {
    foreach($nic in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()){
        foreach($ua in $nic.GetIPProperties().UnicastAddresses){
            if($ua.Address.AddressFamily -eq [Net.Sockets.AddressFamily]::InterNetwork){
                $a=[string]$ua.Address
                Log ($nic.Name+' | '+$nic.NetworkInterfaceType+' | '+$nic.OperationalStatus+' | IPv4='+$a+' | '+(IPv4Class $a))
                if($nic.OperationalStatus -eq 'Up' -and (IPv4Class $a) -in @('PRIVATE_LAN','OTHER_UNICAST')){$script:candidates+= $a}
            }
        }
    }
}
if($ips.Count){
    $wizard=@($ips|Where-Object {$_.AddressState -eq 'Preferred' -and !$_.SkipAsSource -and (IPv4Class $_.IPAddress) -in @('PRIVATE_LAN','OTHER_UNICAST')})
    Log ('Wizard-style IPv4 candidates: '+(($wizard|Select-Object -ExpandProperty IPAddress -Unique)-join ', '))
}else{Log 'NetTCPIP API returned no addresses or was unavailable; consult the .NET fallback.'}
$candidates=@($candidates|Sort-Object -Unique)
Log ('Active adapter IPv4 candidates: '+($candidates -join ', '))
if(!$candidates.Count){Log 'No active non-loopback IPv4 found. Check adapter state, DHCP/APIPA and driver/service evidence.'}
Log 'An IPv6 address contains colons; this is normal and is not a usable IPv4 address.'
Section '03 Routes, DNS and network services'
Check 'IPv4 routes' {Rows (Get-NetRoute -AddressFamily IPv4|Where-Object {$_.DestinationPrefix -eq '0.0.0.0/0' -or $_.NextHop -ne '0.0.0.0'}|Select-Object InterfaceIndex,DestinationPrefix,NextHop,RouteMetric,State)}
Check 'DNS' {Rows (Get-DnsClientServerAddress -AddressFamily IPv4|Select-Object InterfaceAlias,InterfaceIndex,@{n='Servers';e={$_.ServerAddresses -join ','}})}
Check 'services' {Rows (Get-Service Dhcp,Dnscache,NlaSvc,netprofm,WlanSvc,BFE,MpsSvc -ErrorAction SilentlyContinue|Select-Object Name,Status,StartType)}
Check 'gateway reachability' {
    $gateways=@(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True'|ForEach-Object {$_.DefaultIPGateway}|Where-Object {$_ -and (IPv4Class $_) -in @('PRIVATE_LAN','OTHER_UNICAST')}|Sort-Object -Unique|Select-Object -First 4)
    foreach($g in $gateways){$ping=New-Object Net.NetworkInformation.Ping;try{$reply=$ping.Send($g,1000);Log ('Local gateway '+$g+' | ICMP '+$reply.Status)}catch{Log ('Gateway probe unavailable: '+$g)}finally{$ping.Dispose()}}
    if(!$gateways.Count){Log 'No IPv4 default gateway; LAN without Internet may still work.'}
}
Section '04 All local TCP listeners, UDP endpoints and MRASIM processes'
Check 'TCP listeners' {
    $script:tcp=@(Get-NetTCPConnection -State Listen -ErrorAction Stop);$script:tcpKnown=$true
    Rows ($script:tcp|Sort-Object LocalPort,LocalAddress|Select-Object LocalAddress,LocalPort,OwningProcess,@{n='Process';e={ProcName $_.OwningProcess}})
}
Check 'UDP endpoints' {
    $script:udp=@(Get-NetUDPEndpoint -ErrorAction Stop);$script:udpKnown=$true
    Rows ($script:udp|Sort-Object LocalPort,LocalAddress|Select-Object LocalAddress,LocalPort,OwningProcess,@{n='Process';e={ProcName $_.OwningProcess}})
}
Check 'MRASIM runtime' {Rows (Get-CimInstance Win32_Process|Where-Object {$_.Name -match '^(MRASIM\.Desktop|mysqld|mysql|php-cgi|php|caddy)\.exe$'}|Select-Object Name,ProcessId,ExecutablePath)}
Check 'related services' {Rows (Get-CimInstance Win32_Service|Where-Object {$_.Name -match 'MRASIM|MySQL|MariaDB|Caddy'}|Select-Object Name,State,StartMode,ProcessId)}
Section '05 MRASIM target ports and local connection probes'
foreach($port in $targetPorts){
    $t=@($tcp|Where-Object LocalPort -eq $port);$u=@($udp|Where-Object LocalPort -eq $port)
    $ts=if(!$tcpKnown){'UNKNOWN (see netstat)'}elseif($t.Count){'LISTENING'}else{'NOT LISTENING'}
    $us=if(!$udpKnown){'UNKNOWN (see netstat)'}elseif($u.Count){'BOUND'}else{'NOT BOUND'}
    Log ('PORT '+$port+' | TCP '+$ts+' | UDP '+$us)
    foreach($x in @($t)+@($u)){Log ('  '+$x.LocalAddress+' | PID='+$x.OwningProcess+' | '+(ProcName $x.OwningProcess))}
    if($port -ne 43791){
        Log ('  TCP loopback 127.0.0.1: '+(TcpProbe '127.0.0.1' $port))
        foreach($a in ($candidates|Select-Object -First 8)){Log ('  TCP own address '+$a+': '+(TcpProbe $a $port))}
    }
}
Log 'Local successful TCP probe proves a listener only, not reachability from another device.'
Log 'MySQL 43306 is intended for local use; do not expose it to the LAN.'
Log 'UDP 43791 is inspected without sending packets.'
Section '06 Port reservations and firewall (read only)'
Check 'profiles' {Rows (Get-NetFirewallProfile|Select-Object Name,Enabled,DefaultInboundAction,DefaultOutboundAction)}
Check 'MRASIM firewall rules' {
    $rules=@(Get-NetFirewallRule -PolicyStore ActiveStore|Where-Object {$_.DisplayName -match 'MRASIM|MySQL|MariaDB|Caddy' -or $_.Name -match 'MRASIM|MySQL|MariaDB|Caddy'})
    Rows ($rules|Select-Object Name,DisplayName,Enabled,Direction,Action,Profile)
    foreach($rule in $rules){Log ('Rule '+$rule.DisplayName);Rows ($rule|Get-NetFirewallPortFilter|Select-Object Protocol,LocalPort,RemotePort)}
}
Check 'excluded ranges IPv4' {Raw 'netsh.exe' 'interface ipv4 show excludedportrange protocol=tcp';Raw 'netsh.exe' 'interface ipv4 show excludedportrange protocol=udp'}
Check 'excluded ranges IPv6' {Raw 'netsh.exe' 'interface ipv6 show excludedportrange protocol=tcp';Raw 'netsh.exe' 'interface ipv6 show excludedportrange protocol=udp'}
Check 'dynamic range' {Raw 'netsh.exe' 'interface ipv4 show dynamicport tcp';Raw 'netsh.exe' 'interface ipv4 show dynamicport udp'}
Section '07 Native command fallbacks (raw output)'
Check 'ipconfig' {Raw 'ipconfig.exe' '/all'}
Check 'netstat' {Raw 'netstat.exe' '-ano'}
Check 'routes' {Raw 'route.exe' 'print -4'}
Section '08 MRASIM configuration port evidence'
$root=Join-Path $context.local 'MRASIM'
foreach($name in @('mysql.ini','mysql-data','mysql-start.log','mysql-output.log','first-run.pending.json','installation.json')){
    Log ($name+' exists='+ (Test-Path -LiteralPath (Join-Path $root $name)))
}
Check 'mysql.ini allowed keys' {
    $file=Join-Path $root 'mysql.ini'
    if(Test-Path -LiteralPath $file -PathType Leaf){
        foreach($line in Get-Content -LiteralPath $file){if($line -match '^\s*(port|bind-address|mysqlx-port|skip-networking)\s*(=|$)'){Log $line}}
    }
}
Check 'network events last 48 hours' {
    $events=@(Get-WinEvent -FilterHashtable @{LogName='System';StartTime=(Get-Date).AddHours(-48);Level=1,2,3} -MaxEvents 1000 -ErrorAction SilentlyContinue|Where-Object {$_.ProviderName -match 'Dhcp|Tcpip|NDIS|WLAN|NetworkProfile|Netwtw|e1d|rt640'}|Select-Object -First 40)
    foreach($e in $events){Log ('Network event: '+$e.TimeCreated+' | '+$e.ProviderName+' | ID '+$e.Id);Log ([string]$e.Message)}
    if(!$events.Count){Log 'No matching recent warning/error in sampled System events.'}
}
Section '09 Summary'
Log ('TCP API available: '+$tcpKnown+' | UDP API available: '+$udpKnown)
Log ('Usable IPv4 candidates: '+($candidates -join ', '))
Log ('Network available (.NET): '+[Net.NetworkInformation.NetworkInterface]::GetIsNetworkAvailable())
Log 'NOT LISTENING means no process observed on that port; it does not prove the port is safe to bind.'
Log 'Reserved/excluded ranges, firewall profile, adapter state and process status are separate possible causes.'
Log 'No change made. Send this report privately; it includes local IPs, process names and network configuration.'
if(!$ReportFile){throw 'Missing report destination'}
[IO.File]::WriteAllLines($ReportFile,$lines.ToArray(),[Text.UTF8Encoding]::new($true))
if($ProgressFile){[IO.File]::WriteAllText($ProgressFile,'DONE',[Text.UTF8Encoding]::new($false))}

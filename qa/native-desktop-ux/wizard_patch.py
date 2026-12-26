"""QA-only exact wizard source adaptation for current/native final recording.
No product source edits or hidden business mutations. Reuse proven wizard controls.
"""
def transform(src):
 old="""   if(!$el.Current.IsPassword -and $el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){
    $pattern.SetValue($value);Start-Sleep -Milliseconds 350
    if($pattern.Current.Value -ceq $value){return}
   }"""
 assert src.count(old)==1
 src=src.replace(old,"   if(!$el.Current.HasKeyboardFocus){throw 'Exact visible edit focus not established'}")
 assert 'SetValue(' not in src
 marker=' [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();'
 assert src.count(marker)==1
 src=src.replace(marker,marker+'\n [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);\n public static void MinimizeConsoles(){foreach(var p in System.Diagnostics.Process.GetProcesses())try{string n=p.ProcessName.ToLowerInvariant();if(n==\"windowsterminal\"||n==\"openconsole\"||n==\"conhost\"||n==\"powershell\"||n==\"pwsh\"||n==\"cmd\"){var h=p.MainWindowHandle;if(h!=IntPtr.Zero)ShowWindowAsync(h,6);}}catch(System.Exception){}}')
 anchor="$phases=New-Object Collections.Generic.List[string]"
 assert src.count(anchor)==1
 # Exact installed process and real visible title, foreground first, never Edge.
 helpers=r"""
$script:CurrentMode='setup'
$script:ExactHost=[IO.Path]::GetFullPath((Join-Path $env:ProgramFiles 'MRASIM\deployment\windows\MRASIM.Desktop.exe'))
function ExactApps {
 $all=@(Get-CimInstance Win32_Process -Filter "Name='MRASIM.Desktop.exe'"|Where-Object {
 $_.ExecutablePath -eq $script:ExactHost -and $_.CommandLine -notmatch '(?:^|\s)--manage(?:\s|$)' -and
 (($script:CurrentMode -eq 'app' -and $_.CommandLine -match '(?:^|\s)--app(?:\s|$)') -or ($script:CurrentMode -eq 'setup' -and $_.CommandLine -notmatch '(?:^|\s)--app(?:\s|$)'))
 })
 $ids=@($all|ForEach-Object ProcessId)
 if(!$ids.Count){return @()}
 return @(Get-Process -Id $ids -ErrorAction SilentlyContinue|Where-Object {$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -eq 'مراسيم'})
}
function Focus-ExactNative([string]$mode,[int]$seconds=40){
 $script:CurrentMode=$mode
 $end=[DateTime]::UtcNow.AddSeconds($seconds)
 do{
  $apps=@(ExactApps);$foreground=[WizardWindow]::GetForegroundWindow()
  $p=@($apps|Where-Object {$_.MainWindowHandle -eq $foreground})
  if($p.Count -ne 1 -and $apps.Count -eq 1){$p=$apps}
  if($p.Count -eq 1){
   $h=$p[0].MainWindowHandle
   [void][WizardWindow]::ShowWindowAsync($h,3);[void][WizardWindow]::SetForegroundWindow($h);Start-Sleep -Milliseconds 350
   if([WizardWindow]::GetForegroundWindow() -eq $h -and [WizardWindow]::IsZoomed($h)){return}
   [Windows.Forms.SendKeys]::SendWait('%{TAB}');Start-Sleep -Milliseconds 300
   if([WizardWindow]::GetForegroundWindow() -eq $h -and [WizardWindow]::IsZoomed($h)){return}
  }
  Start-Sleep -Milliseconds 400
 }while([DateTime]::UtcNow -lt $end)
 throw 'Exact installed native foreground mode not verified'
}
"""
 src=src.replace(anchor,helpers+"\n"+anchor)
 # Stage screenshot must be actual maximum foreground native window.
 a="function Stage([string]$s){\n $phases.Add($s)"
 assert src.count(a)==1
 src=src.replace(a,"function Stage([string]$s){\n Focus-ExactNative $script:CurrentMode\n [WizardWindow]::MinimizeConsoles()\n $phases.Add($s)")
 # Only return exact foreground HWND when selecting controls. Never old background setup/app.
 i=src.index("function Apps {");j=src.index("function Find-Control(",i)
 src=src[:i]+r"""function Apps {
 $foreground=[WizardWindow]::GetForegroundWindow()
 return @(ExactApps|Where-Object {$_.MainWindowHandle -eq $foreground})
}
"""+src[j:]
 # Initial entry must be visible after actual setup max; owner login switches mode only after visible native Open button.
 a="$ready=Later 'Button' '^تجهيز التطبيق$' 150";assert src.count(a)==1
 src=src.replace(a,"Focus-ExactNative 'setup' 150\n"+a)
 a="Button 'فتح تسجيل الدخول'\n$null=Later";assert src.count(a)==1
 src=src.replace(a,"Button 'فتح تسجيل الدخول'\nFocus-ExactNative 'app' 160\n$null=Later")
 # Real focus through UIA and keyboard operates actual visible controls; keep existing proven InvokePattern for native setup buttons.
 return src

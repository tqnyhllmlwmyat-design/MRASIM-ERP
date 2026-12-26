# Engineering-only synthetic Windows UI test: exact staff pointer helper,
# no MRASIM install, package, product data, auth call or private credentials.
param([Parameter(Mandatory=$true)][ValidateSet('old','fixed')][string]$Mode,[Parameter(Mandatory=$true)][string]$Result)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,UIAutomationClient,UIAutomationTypes
if($Mode -ceq 'fixed'){Add-Type -AssemblyName WindowsBase}
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class StaffRecorderInput {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr info);
}
'@
$dir=Join-Path $env:RUNNER_TEMP ('staff-pointer-synthetic-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir|Out-Null
$marker=Join-Path $dir 'clicked.txt'
$childSource=@'
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase
$w=New-Object Windows.Window;$w.Title='Synthetic Login Pointer Test';$w.Width=540;$w.Height=360
$w.WindowStartupLocation='CenterScreen';$w.Topmost=$true
$panel=New-Object Windows.Controls.StackPanel;$panel.Margin='24'
$user=New-Object Windows.Controls.TextBox;$user.Text='localqa';$user.Height=36
[Windows.Automation.AutomationProperties]::SetName($user,'اسم المستخدم')
$panel.Children.Add($user)|Out-Null
$pass=New-Object Windows.Controls.PasswordBox;$pass.Password='synthetic-not-a-real-credential';$pass.Height=36
[Windows.Automation.AutomationProperties]::SetName($pass,'كلمة المرور')
$panel.Children.Add($pass)|Out-Null
$b=New-Object Windows.Controls.Button;$b.Content='تسجيل الدخول';$b.Height=42
[Windows.Automation.AutomationProperties]::SetName($b,'تسجيل الدخول')
$b.Add_Click({[IO.File]::WriteAllText($env:STAFF_POINTER_TEST_MARKER,'ACTUAL_VISIBLE_CLICK');$b.Content='CLICKED'})
$panel.Children.Add($b)|Out-Null
$w.Content=$panel;$w.Add_ContentRendered({$w.Activate();$pass.Focus()|Out-Null})
$w.ShowDialog()|Out-Null
'@
$ps=Join-Path $PSHOME 'powershell.exe'
$psi=[Diagnostics.ProcessStartInfo]::new($ps)
$psi.Arguments='-NoProfile -STA -ExecutionPolicy Bypass -EncodedCommand '+[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($childSource))
$psi.UseShellExecute=$false;$psi.EnvironmentVariables['STAFF_POINTER_TEST_MARKER']=$marker
$child=[Diagnostics.Process]::Start($psi)
$stage='wait-window';$typeAvailable=$false;$shotProof=@()
try{
 $until=[DateTime]::UtcNow.AddSeconds(25)
 do{$child.Refresh();if($child.MainWindowHandle -ne [IntPtr]::Zero){[void][StaffRecorderInput]::SetForegroundWindow($child.MainWindowHandle);Start-Sleep -Milliseconds 200;if([StaffRecorderInput]::GetForegroundWindow() -eq $child.MainWindowHandle){break}};Start-Sleep -Milliseconds 250}while([DateTime]::UtcNow -lt $until)
 if([StaffRecorderInput]::GetForegroundWindow() -ne $child.MainWindowHandle -or $child.MainWindowHandle -eq [IntPtr]::Zero){throw 'synthetic foreground unavailable'}
 function Window{
  $h=[StaffRecorderInput]::GetForegroundWindow()
  $actual=[System.Windows.Automation.AutomationElement]::FromHandle($h)
  if($h -ne $child.MainWindowHandle -or $actual.Current.ProcessId -ne $child.Id -or $actual.Current.Name -cne 'Synthetic Login Pointer Test'){throw 'synthetic exact foreground changed'}
  return @{handle=$h;element=$actual}
 }
 function Staff-LoginControls{
  $w=Window;$all=@($w.element.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition))
  $u=@($all|Where-Object {$_.Current.Name -ceq 'اسم المستخدم' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit})
  $pw=@($all|Where-Object {$_.Current.Name -ceq 'كلمة المرور' -and $_.Current.IsPassword})
  $b=@($all|Where-Object {$_.Current.Name -ceq 'تسجيل الدخول' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button})
  if($u.Count -ne 1 -or $pw.Count -ne 1 -or $b.Count -ne 1){throw 'synthetic visible controls unavailable'}
  return @{window=$w;user=$u[0];pass=$pw[0];login=$b[0]}
 }
 function Shot($suffix){$script:shotProof+=@($suffix)}
 $tokens=$null;$errors=$null
 $source=Join-Path $PSScriptRoot 'independent-renewal-staff-uia.ps1'
 $ast=[System.Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$errors)
 if($errors.Count){throw 'exact QA helper parser failed'}
 foreach($name in @('Visible','ReadValue','StaffLoginPointHits','Click-StaffLogin')){
  $fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq $name},$true)
  if(!$fn){throw 'exact helper function missing'}
  . ([scriptblock]::Create($fn.Extent.Text))
 }
 $stage='exact-visible-controls'
 $c=Staff-LoginControls
 if((ReadValue $c.user) -cne 'localqa' -or !$c.pass.Current.IsPassword){throw 'synthetic visible controls readback failed'}
 # Same original order: first obtain real BoundingRectangle, then create
 # Point. The old native assembly set is deliberately unchanged.
 $stage='point-type-resolution'
 $rect=$c.login.Current.BoundingRectangle
 try{
  $point=if($Mode -ceq 'old'){[System.Windows.Point]::new()}else{[System.Windows.Point]::new([double]0,[double]0)}
  $typeAvailable=$true
 }catch{
  @{mode=$Mode;state='TYPE_ERROR';stage=$stage;typeAvailable=$false;exceptionClass=$_.Exception.GetType().FullName;errorId=$_.FullyQualifiedErrorId;clickReached=$false}|ConvertTo-Json -Compress|Set-Content -LiteralPath $Result -Encoding UTF8
  exit 0
 }
 $stage='exact-hit-test-click'
 Click-StaffLogin $c.window $c.login
 $until=[DateTime]::UtcNow.AddSeconds(5)
 while(!(Test-Path -LiteralPath $marker) -and [DateTime]::UtcNow -lt $until){Start-Sleep -Milliseconds 100}
 if(!(Test-Path -LiteralPath $marker) -or (Get-Content -LiteralPath $marker -Raw) -cne 'ACTUAL_VISIBLE_CLICK'){throw 'synthetic actual click event not observed'}
 if(($shotProof -join ',') -cne 'staff-login-pointer-verified,staff-login-submitted'){throw 'synthetic exact click stage markers absent'}
 @{mode=$Mode;state='ACTUAL_VISIBLE_CLICK';stage=$stage;typeAvailable=$typeAvailable;clickReached=$true;proof=$shotProof}|ConvertTo-Json -Compress|Set-Content -LiteralPath $Result -Encoding UTF8
}catch{
 @{mode=$Mode;state='MECHANICAL_ERROR';stage=$stage;typeAvailable=$typeAvailable;exceptionClass=$_.Exception.GetType().FullName;errorId=$_.FullyQualifiedErrorId;scriptLine=$_.InvocationInfo.ScriptLineNumber;clickReached=(Test-Path -LiteralPath $marker);proof=$shotProof}|ConvertTo-Json -Compress|Set-Content -LiteralPath $Result -Encoding UTF8
}finally{
 if(!$child.HasExited){[void]$child.CloseMainWindow();if(!$child.WaitForExit(5000)){$child.Kill();$child.WaitForExit()}}
 $child.Dispose();Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
}

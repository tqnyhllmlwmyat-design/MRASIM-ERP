# Actual installed staff login fallback through visible WebView2 UIAutomation.
# Synthetic password enters only via stdin and masked input; never args/log.
param([Parameter(Mandatory=$true)][string]$Install,[Parameter(Mandatory=$true)][string]$EvidencePrefix,[switch]$AllowVisibleLogout)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,UIAutomationClient,UIAutomationTypes,WindowsBase
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class StaffRecorderInput {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr info);
}
'@
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false),$true)
try{$password=$reader.ReadToEnd().TrimEnd([char]13,[char]10)}finally{$reader.Dispose()}
if($password -cnotmatch '\ASynthetic-[a-f0-9]{36}!\z'){throw 'Only disposable synthetic QA password accepted'}
$expected=Join-Path (Get-Item -LiteralPath $Install -Force).FullName 'deployment\windows\MRASIM.Desktop.exe'
function Window{
 $h=[StaffRecorderInput]::GetForegroundWindow();if($h -eq [IntPtr]::Zero){throw 'No actual installed foreground'}
 $e=[System.Windows.Automation.AutomationElement]::FromHandle($h)
 if(!$e -or $e.Current.Name -cne 'مراسيم' -or $e.Current.IsOffscreen){throw 'Actual installed app is not foreground'}
 $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($e.Current.ProcessId)"
 if(!$p.ExecutablePath -or [IO.Path]::GetFullPath($p.ExecutablePath) -ine $expected -or !$p.CommandLine -or $p.CommandLine -notmatch '(?:^|\s)--app(?:\s|$)' -or $p.CommandLine -match '(?:^|\s)--manage(?:\s|$)'){throw 'Exact installed staff host required'}
 return @{handle=$h;element=$e}
}
function Visible($e){try{$v=$e.Current;$r=$v.BoundingRectangle;return (!$v.IsOffscreen -and $v.IsEnabled -and $r.Width -ge 4 -and $r.Height -ge 4)}catch{return $false}}
function Desc($w){return @(foreach($e in $w.element.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){$e})}
function Is-FocusedStaffControl($w,$e){
 try{
  $actual=Window
  $focus=[System.Windows.Automation.AutomationElement]::FocusedElement
  return ($actual.handle -eq $w.handle -and $focus -and $focus.Current.HasKeyboardFocus -and (Visible $e) -and [System.Windows.Automation.Automation]::Compare($focus,$e))
 }catch{return $false}
}
function Focus-StaffControl($w,$e){
 if([StaffRecorderInput]::GetForegroundWindow() -ne $w.handle -or !(Visible $e)){throw 'Visible installed staff control not foreground'}
 $e.SetFocus();Start-Sleep -Milliseconds 250
 if(!(Is-FocusedStaffControl $w $e)){throw 'Actual visible staff input keyboard focus not verified'}
}
function Click($w,$e){
 # Real keyboard activation of exact verified visible control; no blind
 # click coordinates, DOM injection or hidden setter.
 Focus-StaffControl $w $e
 if($e.Current.ControlType -in @([System.Windows.Automation.ControlType]::Button,[System.Windows.Automation.ControlType]::Hyperlink,[System.Windows.Automation.ControlType]::MenuItem)){[Windows.Forms.SendKeys]::SendWait('{ENTER}')}
 elseif($e.Current.ControlType -eq [System.Windows.Automation.ControlType]::ComboBox){[Windows.Forms.SendKeys]::SendWait('%{DOWN}')}
 else{throw 'Actual visible staff control has no allowed activation'}
 Start-Sleep -Milliseconds 300
}
# Reopened WebView2 login after a real logout can lose actual keyboard
# activation despite the UIA focus readback. Use the genuine visible mouse
# control once, with raw hit-test and exact installed foreground validation.
function StaffLoginPointHits($w,$target,[System.Windows.Point]$point){
 try{
  $actual=Window
  if($actual.handle -ne $w.handle -or !(Visible $target) -or $target.Current.Name -cne 'تسجيل الدخول' -or $target.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button){return $false}
  $b=$actual.element.Current.BoundingRectangle
  if($point.X -le $b.Left -or $point.X -ge $b.Right -or $point.Y -le $b.Top -or $point.Y -ge $b.Bottom){return $false}
  $node=[System.Windows.Automation.AutomationElement]::FromPoint($point)
  $walker=[System.Windows.Automation.TreeWalker]::RawViewWalker
  for($i=0;$node -and $i -lt 16;$i++){
   if([System.Windows.Automation.Automation]::Compare($node,$target)){return $true}
   $node=$walker.GetParent($node)
  }
 }catch{}
 return $false
}
function Click-StaffLogin($w,$target){
 $pointerStage='visible_target'
 try{
 if(!(Visible $target)){throw 'Exact renewed staff login button unavailable'}
 $r=$target.Current.BoundingRectangle
 $pointerStage='point_init'
 $points=@();$cp=[System.Windows.Point]::new([double]0,[double]0)
 try{if($target.TryGetClickablePoint([ref]$cp)){$points+=@($cp)}}catch{}
 foreach($fx in @(0.5,0.25,0.75)){foreach($fy in @(0.5,0.25,0.75)){$points+=@([System.Windows.Point]::new([double]([int]($r.X+$r.Width*$fx)),[double]([int]($r.Y+$r.Height*$fy))))}}
 $pointerStage='hit_test'
 $point=$null
 foreach($p in $points){$rounded=[System.Windows.Point]::new([double]([int]$p.X),[double]([int]$p.Y));if(StaffLoginPointHits $w $target $rounded){$point=$rounded;break}}
 if($null -eq $point){throw 'Exact renewed staff login pointer hit not verified'}
 $pointerStage='pointer_move'
 if(![StaffRecorderInput]::SetCursorPos([int]$point.X,[int]$point.Y)){throw 'Actual renewed staff login pointer move failed'}
 Start-Sleep -Milliseconds 150
 $pointerStage='target_recheck'
 $fresh=Staff-LoginControls
 if($fresh.window.handle -ne $w.handle -or (ReadValue $fresh.user) -cne 'localqa' -or !$fresh.pass.Current.IsPassword -or !(StaffLoginPointHits $fresh.window $fresh.login $point)){throw 'Exact renewed staff login target changed before submit'}
 $pointerStage='pre_click_capture'
 Shot 'staff-login-pointer-verified'
 if(!(StaffLoginPointHits $fresh.window $fresh.login $point)){throw 'Exact renewed staff login target changed before submit'}
 $pointerStage='physical_click'
 [StaffRecorderInput]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
 [StaffRecorderInput]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
 $pointerStage='post_click_capture'
 Shot 'staff-login-submitted'
 }catch{
  $known=@('Exact renewed staff login button unavailable','Exact renewed staff login pointer hit not verified','Actual renewed staff login pointer move failed','Exact renewed staff login target changed before submit')
  if($_.Exception.Message -cin $known){throw}
  $kind=$_.Exception.GetType().Name -replace '[^A-Za-z0-9_]',''
  $err=([string]$_.FullyQualifiedErrorId -split ',')[0] -replace '[^A-Za-z0-9_]',''
  throw ("STAFF_POINTER_MECHANICAL:"+$pointerStage+":"+$kind+":"+$err)
 }
}
function Shot($suffix){
 $screen=[Windows.Forms.SystemInformation]::VirtualScreen;$bmp=[Drawing.Bitmap]::new($screen.Width,$screen.Height);$g=[Drawing.Graphics]::FromImage($bmp)
 try{$g.CopyFromScreen($screen.Left,$screen.Top,0,0,$bmp.Size);$bmp.Save($EvidencePrefix+'-'+$suffix+'.png',[Drawing.Imaging.ImageFormat]::Png)}finally{$g.Dispose();$bmp.Dispose()}
}
function Type-StaffValue($w,$e,[string]$value,[bool]$masked){
 if($e.Current.ControlType -ne [System.Windows.Automation.ControlType]::Edit -or $e.Current.IsPassword -ne $masked){throw 'Actual visible input masking differs'}
 # Synthetic fixture values contain no SendKeys metacharacters. Real typing
 # avoids the intermittent clipboard race while the reopened WebView loads.
 if((!$masked -and $value -cne 'localqa') -or ($masked -and $value -cnotmatch '\ASynthetic-[a-f0-9]{36}!\z')){throw 'Visible staff synthetic keyboard input rejected'}
 Focus-StaffControl $w $e
 if(!(Is-FocusedStaffControl $w $e)){throw 'Actual visible staff input keyboard focus not verified'}
 [Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait($value);Start-Sleep -Milliseconds 450
 if(!(Is-FocusedStaffControl $w $e)){throw 'Actual visible staff input keyboard focus not verified'}
}
function Staff-LoginControls {
 $q=Window;$all=Desc $q
 $u=@($all|Where-Object {try{(Visible $_) -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and !$_.Current.IsPassword -and $_.Current.Name -match '^اسم المستخدم(\s*\*)?$'}catch{$false}})
 $pw=@($all|Where-Object {try{(Visible $_) -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $_.Current.IsPassword -and $_.Current.Name -match '^كلمة المرور(\s*\*)?$'}catch{$false}})
 $buttons=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'تسجيل الدخول' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button}catch{$false}})
 if($u.Count -ne 1 -or $pw.Count -ne 1 -or $buttons.Count -ne 1){throw 'Visible installed staff form controls missing'}
 return @{window=$q;user=$u[0];pass=$pw[0];login=$buttons[0]}
}
function ReadValue($e){
 $pattern=$null
 if($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){return $pattern.Current.Value}
 return ''
}
function Logout-VisibleAuthorizedStaff($w,$all){
 $staff=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'Synthetic worker'}catch{$false}})
 $role=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'QA_BRANCH'}catch{$false}})
 $menus=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'قائمة الحساب' -and $_.Current.ControlType -in @([System.Windows.Automation.ControlType]::Button,[System.Windows.Automation.ControlType]::Hyperlink,[System.Windows.Automation.ControlType]::MenuItem)}catch{$false}})
 if(!$staff.Count -or !$role.Count -or $menus.Count -ne 1){return $false}
 # Reopened renewed session is truly authorized. To prove new login, use
 # only the actual visible account menu and application's own logout action.
 Shot 'staff-before-visible-logout';Click $w $menus[0]
 $until=[DateTime]::UtcNow.AddSeconds(15);$logout=$null;$q=$null
 do{
  try{$q=Window;$choices=@((Desc $q)|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'تسجيل الخروج' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button}catch{$false}})
   if($choices.Count -eq 1){$logout=$choices[0];break}
  }catch{}
  Start-Sleep -Milliseconds 200
 }while([DateTime]::UtcNow -lt $until)
 if(!$logout){throw 'Expected actual visible account logout control unavailable'}
 Shot 'staff-account-menu';Click $q $logout
 return $true
}
$preexistingSessionSeen=$false;$visibleLogoutPerformed=$false;
$end=[DateTime]::UtcNow.AddSeconds(90);$w=$null;$user=$null;$pass=$null;$login=$null
while([DateTime]::UtcNow -lt $end){
 try{
  $q=Window;$all=Desc $q
  $u=@($all|Where-Object {try{(Visible $_) -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and !$_.Current.IsPassword -and $_.Current.Name -match '^اسم المستخدم(\s*\*)?$'}catch{$false}})
  $pw=@($all|Where-Object {try{(Visible $_) -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $_.Current.IsPassword -and $_.Current.Name -match '^كلمة المرور(\s*\*)?$'}catch{$false}})
  $b=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'تسجيل الدخول' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button}catch{$false}})
  if($u.Count -eq 1 -and $pw.Count -eq 1 -and $b.Count -eq 1){$w=$q;$user=$u[0];$pass=$pw[0];$login=$b[0];break}
  if($AllowVisibleLogout -and !$visibleLogoutPerformed){
   if(Logout-VisibleAuthorizedStaff $q $all){$preexistingSessionSeen=$true;$visibleLogoutPerformed=$true}
  }
 }catch{if($_.Exception.Message -eq 'Expected actual visible account logout control unavailable'){throw}}
 Start-Sleep -Milliseconds 300
}
if(!$w){throw 'Visible installed staff form controls missing'}
# Wait for real provider/initial session repaint, then reacquire controls.
Start-Sleep -Milliseconds 1200
$controls=Staff-LoginControls
Shot 'staff-login-before'
$typed=$false
for($attempt=0;$attempt -lt 2;$attempt++){
 $controls=Staff-LoginControls
 Type-StaffValue $controls.window $controls.user 'localqa' $false
 $fresh=Staff-LoginControls
 if((ReadValue $fresh.user) -ceq 'localqa'){$typed=$true;break}
 Start-Sleep -Milliseconds 600
}
if(!$typed){throw 'Visible username input differs'}
$controls=Staff-LoginControls
try{Type-StaffValue $controls.window $controls.pass $password $true}finally{$password=$null}
# Password control must still be masked; no plaintext input read.
$fresh=Staff-LoginControls
if(!$fresh.pass.Current.IsPassword){throw 'Staff password input no longer masked'}
if((ReadValue $fresh.user) -cne 'localqa'){throw 'Visible username input differs'}
Shot 'staff-login-masked'
if($AllowVisibleLogout){Click-StaffLogin $fresh.window $fresh.login}
else{Click $fresh.window $fresh.login}
$end=[DateTime]::UtcNow.AddSeconds(90);$scope=$null;$visibleError=$false
while([DateTime]::UtcNow -lt $end){
 try{
  $q=Window;$all=Desc $q
  $loginErrors=@($all|Where-Object {try{(Visible $_) -and $_.Current.ControlType -in @([System.Windows.Automation.ControlType]::Text,[System.Windows.Automation.ControlType]::StatusBar) -and $_.Current.Name -match 'اسم المستخدم أو كلمة المرور غير صحيحة|تعذر الاتصال بالخادم|انتهت صلاحية التفويض'}catch{$false}})
  if($loginErrors.Count){$visibleError=$true;break}
  $staff=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'Synthetic worker'}catch{$false}})
  $role=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'QA_BRANCH'}catch{$false}})
  $combo=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'نطاق الفرع' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::ComboBox}catch{$false}})
  if($staff.Count -ge 1 -and $role.Count -ge 1 -and $combo.Count -eq 1){$w=$q;$scope=$combo[0];break}
 }catch{}
 Start-Sleep -Milliseconds 300
}
if($visibleError){Shot 'staff-login-visible-rejection';throw 'Visible staff login rejection message observed'}
if(!$scope){Shot 'staff-login-final-visible-state';throw 'Visible authenticated staff, branch role and scope not jointly observed'}
Shot 'staff-dashboard'
# Actual visible dropdown, not hidden DOM or backend session. Confirm
# the exact available branch option and use verified keyboard navigation.
function Staff-SelectionContainer($item){
 $pat=$null;if($item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$pat)){return $pat.Current.SelectionContainer};return $null
}
Click $w $scope
$end=[DateTime]::UtcNow.AddSeconds(12);$branch=$null;$wrongSeen=$false;$ordered=@()
while([DateTime]::UtcNow -lt $end){
 try{
  $q=Window;$all=Desc $q
  $visibleItems=@($all|Where-Object {try{(Visible $_) -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::ListItem}catch{$false}})
  $matches=@($visibleItems|Where-Object {$_.Current.Name -ceq 'Synthetic branch'})
  if(@($visibleItems|Where-Object {$_.Current.Name -ceq 'Synthetic organization'}).Count){$wrongSeen=$true;break}
  if($matches.Count -eq 1){
   $branch=$matches[0];$w=$q
   $container=Staff-SelectionContainer $branch
   if($container){
    $ordered=@($visibleItems|Where-Object {try{$c=Staff-SelectionContainer $_;$c -and [System.Windows.Automation.Automation]::Compare($c,$container)}catch{$false}})
   }else{
    $ordered=@(foreach($item in (Desc @{element=$scope})){if((Visible $item) -and $item.Current.ControlType -eq [System.Windows.Automation.ControlType]::ListItem){$item}})
   }
   break
  }
 }catch{}
 Start-Sleep -Milliseconds 250
}
if($wrongSeen){throw 'Unexpected visible root organization scope option'}
if(!$branch -or !$ordered.Count -or $ordered.Count -gt 100){throw 'Actual visible independent branch option unavailable'}
# The actual product caption "جميع الفروع" is the all-authorized-branches
# filter. This fixture exposes exactly its one allowed branch, never root.
$visibleScopeNames=@($ordered|ForEach-Object {$_.Current.Name})
if($visibleScopeNames.Count -ne 2 -or $visibleScopeNames[0] -cne 'جميع الفروع' -or $visibleScopeNames[1] -cne 'Synthetic branch'){throw 'Unexpected visible branch scope option list'}
$positions=@(for($i=0;$i -lt $ordered.Count;$i++){if($ordered[$i].Current.Name -ceq 'Synthetic branch'){$i}})
if($positions.Count -ne 1){throw 'Actual visible independent branch option unavailable'}
Shot 'staff-branch-options'
$null=Window
[Windows.Forms.SendKeys]::SendWait('{HOME}')
for($i=0;$i -lt $positions[0];$i++){[Windows.Forms.SendKeys]::SendWait('{DOWN}');Start-Sleep -Milliseconds 100}
[Windows.Forms.SendKeys]::SendWait('{ENTER}');Start-Sleep -Milliseconds 400
$end=[DateTime]::UtcNow.AddSeconds(20);$selected=$false
while([DateTime]::UtcNow -lt $end){
 try{
  $q=Window;$all=Desc $q
  $combo=@($all|Where-Object {try{(Visible $_) -and $_.Current.Name -ceq 'نطاق الفرع' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::ComboBox}catch{$false}})
  if($combo.Count -eq 1){
   $sp=$null;$selectedNames=@()
   if($combo[0].TryGetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern,[ref]$sp)){try{$selectedNames=@($sp.Current.GetSelection()|ForEach-Object {$_.Current.Name})}catch{}}
   if((ReadValue $combo[0]) -ceq 'Synthetic branch' -or ($selectedNames.Count -eq 1 -and $selectedNames[0] -ceq 'Synthetic branch')){$selected=$true;break}
   foreach($item in (Desc @{element=$combo[0]})){
    $sp=$null
    if($item.Current.Name -ceq 'Synthetic branch' -and $item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$sp) -and $sp.Current.IsSelected){$selected=$true;break}
   }
   if($selected){break}
  }
 }catch{}
 Start-Sleep -Milliseconds 250
}
if(!$selected){throw 'Visible branch selection not confirmed'}
Shot 'staff-branch-selected'
[Console]::WriteLine((@{state='VISIBLE_STAFF_ACCESS';staff_name='Synthetic worker';branch_name='Synthetic branch';role_code='QA_BRANCH';visible_scope_options=@('جميع الفروع','Synthetic branch');preexisting_authenticated_session_seen=$preexistingSessionSeen;visible_logout_performed=$visibleLogoutPerformed;login_activation=$(if($AllowVisibleLogout){'verified_native_pointer'}else{'verified_native_keyboard'});scope_method='actual_visible_ui_names_only';exact_session_ids_observed=$false}|ConvertTo-Json -Compress))

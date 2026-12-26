# Actual visible installed WebView2 setup controls via Windows UI Automation.
# Never uses CDP, ExecuteScript, native bridge, application API or database.
param([Parameter(Mandatory=$true)][ValidateSet('click','prepare-click','fill','check','copy','select','assert','disabled')][string]$Action,
 [Parameter(Mandatory=$true)][string]$InstalledHost,[string]$NamePattern='.*',[string]$AutomationId,
 [ValidateSet('Any','Button','Edit','RadioButton','CheckBox','ComboBox','Text','ListItem')][string]$Kind='Any',
 [string]$AfterButton,[string]$OptionPattern,[int]$Timeout=90,[switch]$Password,[switch]$FirstOption)
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes,WindowsBase
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class SetupVisibleUia {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint dx,uint dy,int data,UIntPtr extra);
}
'@
$expected=[IO.Path]::GetFullPath($InstalledHost)
function Foreground {
 $h=[SetupVisibleUia]::GetForegroundWindow()
 $root=[System.Windows.Automation.AutomationElement]::FromHandle($h)
 if(!$root -or $root.Current.Name -cne 'مراسيم' -or $root.Current.IsOffscreen){throw 'Actual installed setup window not foreground'}
 $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($root.Current.ProcessId)"
 if(!$proc.ExecutablePath -or [IO.Path]::GetFullPath($proc.ExecutablePath) -ine $expected -or $proc.CommandLine -match ' --(?:app|manage)(?: |$)'){throw 'Actual foreground not exact installed wizard'}
 return $root
}
function Descendants($root){@(foreach($el in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)){$el})}
function Locate {
 $root=Foreground;$all=Descendants $root;$start=0
 if($AfterButton){
  $anchors=@(for($i=0;$i -lt $all.Count;$i++){try{$v=$all[$i].Current;if($v.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $v.Name.Trim() -match $AfterButton){$i}}catch{}})
  if($anchors.Count -ne 1){return $null};$start=[int]$anchors[0]+1
 }
 $matches=@(for($i=$start;$i -lt $all.Count;$i++){try{
  $v=$all[$i].Current
  if(($Kind -eq 'Any' -or $v.ControlType.ProgrammaticName -eq ('ControlType.'+$Kind)) -and (!$AutomationId -or $v.AutomationId -ceq $AutomationId) -and $v.Name -match $NamePattern){$all[$i];if($AfterButton){break}}
 }catch{}})
 if($matches.Count -eq 1){return $matches[0]}
 $visible=@($matches|Where-Object {try{!$_.Current.IsOffscreen}catch{$false}})
 if($visible.Count -eq 1){return $visible[0]}
 return $null
}
function Wheel($root,[int]$delta){
 $root=Foreground;$r=$root.Current.BoundingRectangle
 if($r.Width -lt 300 -or $r.Height -lt 200){throw 'Actual wizard bounds unavailable'}
 [void][SetupVisibleUia]::SetCursorPos([int]($r.X+$r.Width*0.48),[int]($r.Y+$r.Height*0.60))
 [SetupVisibleUia]::mouse_event(0x0800,0,0,$delta,[UIntPtr]::Zero)
 Start-Sleep -Milliseconds 200
}
function VisibleTarget {
 $end=[DateTime]::UtcNow.AddSeconds($Timeout);$cycles=0
 while([DateTime]::UtcNow -lt $end){
  try{$el=Locate}catch{
   if($_.FullyQualifiedErrorId -notmatch 'ElementNotAvailableException' -and $_.Exception.InnerException -isnot [System.Windows.Automation.ElementNotAvailableException] -and $_.Exception -isnot [System.Windows.Automation.ElementNotAvailableException]){throw}
   Start-Sleep -Milliseconds 200;continue
  }
  if($el){
   try{
    if(!$el.Current.IsOffscreen -and $el.Current.BoundingRectangle.Width -gt 2 -and $el.Current.BoundingRectangle.Height -gt 2){return $el}
    $scroll=$null
    if($el.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView();Start-Sleep -Milliseconds 200}
    elseif($el.Current.IsKeyboardFocusable){$el.SetFocus();Start-Sleep -Milliseconds 200}
   }catch [System.Windows.Automation.ElementNotAvailableException]{}
  }
  if(($cycles%3) -eq 0){$delta=if(([math]::Floor($cycles/36)%2) -eq 0){-480}else{480};Wheel (Foreground) $delta}
  $cycles++;Start-Sleep -Milliseconds 200
 }
 throw 'Required uniquely visible setup control not found'
}
function Point-HitsTarget($target,[System.Windows.Point]$point){
 try{
  $root=Foreground;$bounds=$root.Current.BoundingRectangle
  if($point.X -le $bounds.Left -or $point.X -ge $bounds.Right -or $point.Y -le $bounds.Top -or $point.Y -ge $bounds.Bottom){return $false}
  $hit=[System.Windows.Automation.AutomationElement]::FromPoint($point)
  if(!$hit){return $false}
  $walker=[System.Windows.Automation.TreeWalker]::RawViewWalker
  $node=$hit
  for($i=0;$node -and $i -lt 16;$i++){
   if([System.Windows.Automation.Automation]::Compare($node,$target)){return $true}
   $node=$walker.GetParent($node)
  }
  # A styled radio card exposes its visible label as Text, while native
  # hit-testing may report its immediate clickable radio ancestor. Accept
  # only that verified ancestor carrying the same exact visible label.
  if($target.Current.ControlType -eq [System.Windows.Automation.ControlType]::Text -and $hit.Current.ControlType -in @([System.Windows.Automation.ControlType]::RadioButton,[System.Windows.Automation.ControlType]::Button,[System.Windows.Automation.ControlType]::CheckBox)){
   $node=$target
   for($i=0;$node -and $i -lt 6;$i++){
    if([System.Windows.Automation.Automation]::Compare($node,$hit) -and $hit.Current.Name.StartsWith($target.Current.Name,[StringComparison]::Ordinal)){return $true}
    $node=$walker.GetParent($node)
   }
  }
 }catch{}
 return $false
}
function Verified-ClickPoint($target){
 try{
  $v=$target.Current;$r=$v.BoundingRectangle
  if($v.IsOffscreen -or !$v.IsEnabled -or $r.Width -lt 3 -or $r.Height -lt 3){return $null}
  $points=@()
  $clickable=[System.Windows.Point]::new()
  try{if($target.TryGetClickablePoint([ref]$clickable)){$points+=@($clickable)}}catch{}
  foreach($fx in @(0.5,0.25,0.75)){foreach($fy in @(0.5,0.25,0.75)){$points+=@([System.Windows.Point]::new($r.X+$r.Width*$fx,$r.Y+$r.Height*$fy))}}
  foreach($point in $points){if(Point-HitsTarget $target $point){return @{point=$point;target=$target}}}
 }catch{}
 return $null
}
function Keyboard-Target($visible){
 try{
  $kind=$visible.Current.ControlType
  if($kind -in @([System.Windows.Automation.ControlType]::Button,[System.Windows.Automation.ControlType]::RadioButton,[System.Windows.Automation.ControlType]::CheckBox,[System.Windows.Automation.ControlType]::ComboBox,[System.Windows.Automation.ControlType]::Edit)){return $visible}
  if($kind -ne [System.Windows.Automation.ControlType]::Text){return $null}
  # The native radio input is styled as a visible text card. Resolve the
  # unique actual accessible actionable control with that exact card title.
  $caption=$visible.Current.Name;$root=Foreground
  $options=@(Descendants $root|Where-Object {try{$q=$_.Current;$q.IsEnabled -and $q.ControlType -in @([System.Windows.Automation.ControlType]::RadioButton,[System.Windows.Automation.ControlType]::Button,[System.Windows.Automation.ControlType]::CheckBox) -and ($q.Name -ceq $caption -or $q.Name.StartsWith($caption+' ',[StringComparison]::Ordinal))}catch{$false}})
  if($options.Count -eq 1){return $options[0]}
 }catch{}
 return $null
}
function Confirm-KeyboardTarget($target,$visible){
 $root=Foreground
 try{
  $focus=[System.Windows.Automation.AutomationElement]::FocusedElement
  if(!$focus -or !$focus.Current.HasKeyboardFocus -or ![System.Windows.Automation.Automation]::Compare($focus,$target)){return $false}
  $q=$visible.Current;$r=$q.BoundingRectangle;$b=$root.Current.BoundingRectangle
  # A visible label may represent a styled radio, but the focused actionable
  # accessibility control must be the exact unique label-associated one.
  return (!$q.IsOffscreen -and $q.IsEnabled -and $r.Width -gt 2 -and $r.Height -gt 2 -and $r.Bottom -gt $b.Top+35 -and $r.Top -lt $b.Bottom-35)
 }catch{return $false}
}
function Verified-KeyboardTarget($visible){
 try{
  $target=Keyboard-Target $visible
  if(!$target -or !$target.Current.IsEnabled -or !$target.Current.IsKeyboardFocusable){return $null}
  $target.SetFocus();Start-Sleep -Milliseconds 250
  $fresh=Locate;if(!$fresh){return $null}
  $target=Keyboard-Target $fresh
  if($target -and (Confirm-KeyboardTarget $target $fresh)){return @{mode='keyboard';target=$target;visible=$fresh}}
 }catch{}
 return $null
}
function Prepare-VisibleClick {
 $end=[DateTime]::UtcNow.AddSeconds([Math]::Min($Timeout,30));$cycles=0
 while([DateTime]::UtcNow -lt $end){
  $target=$null;try{$target=Locate}catch{}
  if($target){
   $verified=Verified-ClickPoint $target
   if($verified){$verified.mode='pointer';return $verified}
   try{
    $scroll=$null
    if($target.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView();Start-Sleep -Milliseconds 150}
    $target=Locate
    if($target){$verified=Verified-ClickPoint $target;if($verified){$verified.mode='pointer';return $verified}}
   }catch{}
   # WebView2 providers sometimes return the outer Pane from FromPoint even
   # for a clearly visible control. No coordinates in that case: use only
   # verified actual keyboard focus and user-equivalent activation.
   if($target){$keyboard=Verified-KeyboardTarget $target;if($keyboard){return $keyboard}}
  }
  $root=Foreground;$bounds=$root.Current.BoundingRectangle
  $delta=if(([math]::Floor($cycles/8)%2) -eq 0){-480}else{480}
  try{if($target){$rect=$target.Current.BoundingRectangle;if($rect.Y+$rect.Height/2 -gt $bounds.Bottom-120){$delta=-480}elseif($rect.Y+$rect.Height/2 -lt $bounds.Top+100){$delta=480}}}catch{}
  Wheel $root $delta;$cycles++
 }
 throw 'Exact visible target pointer hit or keyboard focus not verified'
}
function ClickVisible($el){
 $verified=Prepare-VisibleClick
 if($verified.mode -eq 'pointer'){
  $point=$verified.point
  [void][SetupVisibleUia]::SetCursorPos([int]$point.X,[int]$point.Y)
  if(!(Point-HitsTarget $verified.target ([System.Windows.Point]::new([int]$point.X,[int]$point.Y)))){throw 'Exact target pointer hit changed before click'}
  [SetupVisibleUia]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[SetupVisibleUia]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
  $script:lastClickInteraction='pointer'
 }else{
  if(!(Confirm-KeyboardTarget $verified.target $verified.visible)){throw 'Exact visible keyboard target focus changed before activation'}
  $kind=$verified.target.Current.ControlType
  if($kind -eq [System.Windows.Automation.ControlType]::Button){[Windows.Forms.SendKeys]::SendWait('{ENTER}')}
  elseif($kind -eq [System.Windows.Automation.ControlType]::RadioButton -or $kind -eq [System.Windows.Automation.ControlType]::CheckBox){[Windows.Forms.SendKeys]::SendWait(' ')}
  elseif($kind -eq [System.Windows.Automation.ControlType]::ComboBox){[Windows.Forms.SendKeys]::SendWait('%{DOWN}')}
  elseif($kind -ne [System.Windows.Automation.ControlType]::Edit){throw 'Visible keyboard target has no permitted activation'}
  $script:lastClickInteraction='keyboard'
 }
 Start-Sleep -Milliseconds 200
}
# A partially clipped WebView2 Edit may report IsOffscreen=false while a
# mouse click lands on the document. Verify real keyboard focus before any
# Ctrl+A / paste; no UIA SetValue or application bridge is used.
function Is-FocusedEdit($target){
 $null=Foreground
 try{
  $focused=[System.Windows.Automation.AutomationElement]::FocusedElement
  if(!$focused){return $false}
  $focus=$focused.Current;$wanted=$target.Current
  if($focus.ControlType -ne [System.Windows.Automation.ControlType]::Edit -or !$focus.HasKeyboardFocus -or $focus.IsOffscreen){return $false}
  if($AutomationId){return ($focus.AutomationId -ceq $AutomationId -and $wanted.AutomationId -ceq $AutomationId)}
  return [System.Windows.Automation.Automation]::Compare($focused,$target)
 }catch{return $false}
}
function Focus-VisibleEdit {
 $target=VisibleTarget
 if($target.Current.ControlType -ne [System.Windows.Automation.ControlType]::Edit -or !$target.Current.IsEnabled){throw 'Expected actual visible Edit unavailable'}
 # Mouse-click is attempted first; accessibility SetFocus is equivalent to
 # keyboard focusing that same known visible Edit, not changing its value.
 ClickVisible $target
 if(!(Is-FocusedEdit $target)){
  $target=VisibleTarget
  $target.SetFocus();Start-Sleep -Milliseconds 250
 }
 if(!(Is-FocusedEdit $target)){throw 'Expected actual visible Edit keyboard focus not verified'}
 return $target
}
function Confirm-TypedVisibleEdit([string]$expectedValue){
 $target=VisibleTarget
 if(!(Is-FocusedEdit $target)){throw 'Visible Edit lost keyboard focus after paste'}
 $pattern=$null
 if(!$target.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){throw 'Visible Edit readback unavailable'}
 # Read-only UIA value verification. The value is never output or logged,
 # and this is never called for a masked password.
 if($pattern.Current.Value -cne $expectedValue){throw 'Visible Edit readback differs from pasted value'}
}
function Visible-ListItems($owner){
 @(Descendants $owner|Where-Object {try{$q=$_.Current;!$q.IsOffscreen -and $q.IsEnabled -and $q.ControlType -eq [System.Windows.Automation.ControlType]::ListItem -and $q.Name}catch{$false}})
}
function Selection-Container($item){
 $pat=$null
 if($item.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$pat)){return $pat.Current.SelectionContainer}
 return $null
}
function Selected-ComboCaption($combo,[string]$caption){
 try{
  $q=$combo.Current
  if($q.AutomationId -cne $AutomationId -or $q.ControlType -ne [System.Windows.Automation.ControlType]::ComboBox -or $q.IsOffscreen){return $false}
  $pat=$null
  if($combo.TryGetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern,[ref]$pat)){
   $selected=@($pat.Current.GetSelection())
   if($selected.Count -eq 1 -and $selected[0].Current.Name -ceq $caption){return $true}
  }
  $pat=$null
  if($combo.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pat) -and $pat.Current.Value -ceq $caption){return $true}
  if($q.Name -ceq $caption){return $true}
  foreach($child in (Descendants $combo)){
   $pat=$null
   if($child.Current.Name -ceq $caption -and $child.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$pat) -and $pat.Current.IsSelected){return $true}
  }
 }catch{}
 return $false
}
function Select-VisibleCombo($combo){
 if(!$AutomationId -or !$OptionPattern){throw 'Visible select identity or option pattern missing'}
 ClickVisible $combo
 Start-Sleep -Milliseconds 500
 $root=Foreground
 # Prefer options scoped to the exact expanded combo. If its popup is a
 # sibling accessibility tree, scope all items to the exact target item's
 # SelectionContainer instead of using unrelated sidebar list items.
 $ordered=@(Visible-ListItems $combo)
 $matches=@($ordered|Where-Object {$_.Current.Name -match $OptionPattern})
 if(!$matches.Count){
  $all=@(Visible-ListItems $root)
  $matches=@($all|Where-Object {$_.Current.Name -match $OptionPattern})
  if(!$matches.Count){throw 'Expected actual visible select option absent'}
  if($matches.Count -gt 1 -and !$FirstOption){throw 'Select option ambiguous'}
  $container=Selection-Container $matches[0]
  if(!$container){throw 'Exact visible select popup container unavailable'}
  $ordered=@($all|Where-Object {try{$c=Selection-Container $_;$c -and [System.Windows.Automation.Automation]::Compare($c,$container)}catch{$false}})
  $matches=@($ordered|Where-Object {$_.Current.Name -match $OptionPattern})
 }
 if(!$matches.Count -or ($matches.Count -gt 1 -and !$FirstOption)){throw 'Exact visible select option absent or ambiguous'}
 $caption=$matches[0].Current.Name
 $positions=@(for($i=0;$i -lt $ordered.Count;$i++){if($ordered[$i].Current.Name -ceq $caption){$i}})
 if($positions.Count -ne 1 -or $ordered.Count -gt 100){throw 'Exact visible select option index unavailable'}
 # Native dropdown keyboard navigation to the verified actual visible item,
 # followed by Enter, never a DOM/SelectionItem setter or hidden field.
 $null=Foreground
 [Windows.Forms.SendKeys]::SendWait('{HOME}');Start-Sleep -Milliseconds 150
 for($i=0;$i -lt $positions[0];$i++){[Windows.Forms.SendKeys]::SendWait('{DOWN}');Start-Sleep -Milliseconds 100}
 [Windows.Forms.SendKeys]::SendWait('{ENTER}');Start-Sleep -Milliseconds 400
 $end=[DateTime]::UtcNow.AddSeconds(8)
 do{
  try{$actual=Locate;if($actual -and (Selected-ComboCaption $actual $caption)){return $caption}}catch{}
  Start-Sleep -Milliseconds 200
 }while([DateTime]::UtcNow -lt $end)
 throw 'Actual visible combo selected option readback mismatch'
}
function Confirm-VisibleCheckbox {
 $el=VisibleTarget;$pattern=$null
 if(!$el.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern,[ref]$pattern) -or $pattern.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On){throw 'Actual visible checkbox checked readback mismatch'}
}
$script:lastClickInteraction='none'
$el=VisibleTarget;$v=$el.Current;$name=$v.Name
if($Action -eq 'assert'){@{action=$Action;name=$name;visible=$true}|ConvertTo-Json -Compress;exit 0}
if($Action -eq 'prepare-click'){$null=Prepare-VisibleClick;@{action=$Action;name=$name;visible=$true}|ConvertTo-Json -Compress;exit 0}
if($Action -eq 'disabled'){if($v.IsEnabled){throw 'Expected visible control is enabled'};@{action=$Action;visible=$true;enabled=$false}|ConvertTo-Json -Compress;exit 0}
if(!$v.IsEnabled){throw 'Expected visible setup control disabled'}
switch($Action){
 'click'{ClickVisible $el}
 'check'{
  if($Kind -eq 'RadioButton'){
   $pattern=$null;if($el.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$pattern)){if(!$pattern.Current.IsSelected){$pattern.Select()}}else{ClickVisible $el}
  }else{
   $pattern=$null;if($el.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern,[ref]$pattern)){if($pattern.Current.ToggleState -ne [System.Windows.Automation.ToggleState]::On){$pattern.Toggle()}}else{ClickVisible $el}
   Confirm-VisibleCheckbox
  }
 }
 'fill'{
  $value=[Console]::In.ReadToEnd()
  if($Password -and !$v.IsPassword){throw 'Expected masked input unavailable'}
  $target=Focus-VisibleEdit
  if($Password -and !$target.Current.IsPassword){throw 'Expected actual focused masked input unavailable'}
  [Windows.Forms.Clipboard]::SetText($value)
  try{
   if(!(Is-FocusedEdit $target)){throw 'Visible Edit focus changed before clipboard paste'}
   [Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 300
   if(!$Password){Confirm-TypedVisibleEdit $value}
   elseif(!(Is-FocusedEdit $target)){throw 'Masked Edit lost focus after paste'}
  }finally{[Windows.Forms.Clipboard]::Clear();$value=$null}
 }
 'copy'{
  if($v.IsPassword){throw 'Private password copy forbidden'}
  $target=Focus-VisibleEdit
  if(!(Is-FocusedEdit $target) -or $target.Current.IsPassword){throw 'Expected actual visible public Edit focus unavailable'}
  [Windows.Forms.Clipboard]::Clear()
  try{[Windows.Forms.SendKeys]::SendWait('^a');[Windows.Forms.SendKeys]::SendWait('^c');Start-Sleep -Milliseconds 300;$value=[Windows.Forms.Clipboard]::GetText();if(!$value){throw 'Visible public copy failed'};@{action=$Action;value=$value;visible=$true}|ConvertTo-Json -Compress;exit 0}
  finally{[Windows.Forms.Clipboard]::Clear()}
 }
 'select'{
  $option=Select-VisibleCombo $el
  @{action=$Action;value=$option;visible=$true}|ConvertTo-Json -Compress;exit 0
 }
}
@{action=$Action;name=$name;visible=$true;interaction=$script:lastClickInteraction}|ConvertTo-Json -Compress

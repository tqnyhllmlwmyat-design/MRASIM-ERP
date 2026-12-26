# Native independent branch maintenance. No local web server is needed.
$ErrorActionPreference='Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
. "$PSScriptRoot\Runtime-FileSha256.ps1"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
. "$PSScriptRoot\Branch-Renewal-Actions.ps1" -Library
[Windows.Forms.Application]::EnableVisualStyles()
$f=[Windows.Forms.Form]::new()
$f.Text='مراسيم | تجديد تفويض الفرع المستقل'
$f.StartPosition='CenterScreen';$f.Size=[Drawing.Size]::new(840,700);$f.MinimumSize=[Drawing.Size]::new(760,620)
$f.RightToLeft='Yes';$f.RightToLeftLayout=$true;$f.Font=[Drawing.Font]::new('Segoe UI',11);$f.BackColor=[Drawing.Color]::FromArgb(247,249,248)
$layout=[Windows.Forms.TableLayoutPanel]::new();$layout.Dock='Fill';$layout.Padding=[Windows.Forms.Padding]::new(18);$layout.ColumnCount=1;$layout.RowCount=6
[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute',54));[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute',72));[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Percent',100));[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute',104));[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute',52));[void]$layout.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute',46));$f.Controls.Add($layout)
$header=[Windows.Forms.Label]::new();$header.Text='إدارة التفويض المحلي للفرع';$header.Dock='Fill';$header.TextAlign='MiddleRight';$header.Font=[Drawing.Font]::new('Segoe UI',18,[Drawing.FontStyle]::Bold);$header.ForeColor=[Drawing.Color]::White;$header.BackColor=[Drawing.Color]::FromArgb(16,68,54);$layout.Controls.Add($header,0,0)
$description=[Windows.Forms.Label]::new();$description.Dock='Fill';$description.Text='يعمل هذا المعالج دون فتح مراسيم. اطلب من المدير المركزي تفويضًا جديدًا موقّعًا باستخدام بصمة التفويض السابق. لا يتم تجديد التفويض بالساعة المحلية ولا تُحذف قائمة المزامنة.';$description.TextAlign='MiddleRight';$layout.Controls.Add($description,0,1)
$output=[Windows.Forms.TextBox]::new();$output.Multiline=$true;$output.ReadOnly=$true;$output.ScrollBars='Vertical';$output.Dock='Fill';$output.RightToLeft='No';$output.Font=[Drawing.Font]::new('Segoe UI',11);$output.BackColor=[Drawing.Color]::White;$layout.Controls.Add($output,0,2)
$bar=[Windows.Forms.FlowLayoutPanel]::new();$bar.Dock='Fill';$bar.FlowDirection='RightToLeft';$bar.WrapContents=$true;$layout.Controls.Add($bar,0,3)
$externalBar=[Windows.Forms.FlowLayoutPanel]::new();$externalBar.Dock='Fill';$externalBar.FlowDirection='RightToLeft';$externalBar.WrapContents=$false;$layout.Controls.Add($externalBar,0,4)
function New-RenewButton([string]$label,$panel=$bar){$b=[Windows.Forms.Button]::new();$b.Text=$label;$b.AutoSize=$true;$b.MinimumSize=[Drawing.Size]::new(145,42);$b.Margin=[Windows.Forms.Padding]::new(5);$panel.Controls.Add($b);return $b}
$status=New-RenewButton 'عرض حالة التفويض'
$choose=New-RenewButton 'اختيار تفويض جديد'
$commit=New-RenewButton 'تأكيد التجديد';$commit.Enabled=$false
$repair=New-RenewButton 'فحص إصلاح السجل'
$repairCommit=New-RenewButton 'تأكيد إصلاح السجل';$repairCommit.Enabled=$false
$open=New-RenewButton 'فتح مراسيم';$open.Enabled=$false
$close=New-RenewButton 'إغلاق'
$externalRepair=New-RenewButton 'فحص سجل الحسابات المحلية' $externalBar
$externalCommit=New-RenewButton 'تأكيد إصلاح سجل الحسابات' $externalBar;$externalCommit.Enabled=$false
$foot=[Windows.Forms.Label]::new();$foot.Dock='Fill';$foot.TextAlign='MiddleRight';$foot.Text='لا يُعرض أي مفتاح خاص أو كلمة مرور.';$foot.ForeColor=[Drawing.Color]::FromArgb(62,68,65);$layout.Controls.Add($foot,0,5)
$script:MaintenanceConfirmed=$false;$script:Candidate=$null;$script:RepairCandidate=$null;$script:ExternalRepairCandidate=$null;$nl=[Environment]::NewLine
function Confirm-StopOnce{
 if($script:MaintenanceConfirmed){return $true}
 $answer=[Windows.Forms.MessageBox]::Show($f,'ستتوقف خدمات مراسيم المحلية والمزامنة مؤقتًا حتى يكتمل التحقق. هل أنهيت العمليات المفتوحة وتوافق على الصيانة؟','تأكيد الصيانة',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Warning)
 if($answer -ne [Windows.Forms.DialogResult]::Yes){return $false}
 $script:MaintenanceConfirmed=$true;return $true
}
function Invoke-NativeRenew([string]$act,$payload){
 if(!(Confirm-StopOnce)){return $null}
 $f.UseWaitCursor=$true;$bar.Enabled=$false;$externalBar.Enabled=$false;$foot.Text='التحقق جارٍ… لا تغلق النافذة.';$f.Refresh()
 try{
  $v=Invoke-BranchRenewalAction $act $payload
  $foot.Text='تم التحقق. بياناتك محفوظة.'
  return $v
 }catch{
  $foot.Text='تعذر التحقق. البيانات محفوظة والخدمات تبقى في وضع آمن.'
  [Windows.Forms.MessageBox]::Show($f,'العملية غير متاحة أو أن الدليل غير مطابق. لا تستبدل ملفات النظام. تحقق من التفويض المركزي أو اطلب إصلاحًا موثقًا.','مراسيم',[Windows.Forms.MessageBoxButtons]::OK,[Windows.Forms.MessageBoxIcon]::Warning)|Out-Null
  return $null
 }finally{$bar.Enabled=$true;$externalBar.Enabled=$true;$f.UseWaitCursor=$false}
}
function Describe-Lease($v){
 $lines=@("الحالة: $($v.state)","المؤسسة: $($v.org)","الفرع: $($v.partition)","العقدة: $($v.node)","التسلسل: $($v.lease_sequence)","بصمة التفويض: $($v.lease_sha256)")
 if($v.PSObject.Properties.Name -contains 'expires_at'){
  $local=[DateTimeOffset]::FromUnixTimeSeconds([long]$v.expires_at).ToLocalTime()
  $lines+=("ينتهي: "+$local.ToString('yyyy-MM-dd HH:mm:ss zzz'))
 }
 if($v.PSObject.Properties.Name -contains 'lease_live'){$lines+=("التفويض ساري: "+$(if($v.lease_live){'نعم'}else{'لا'}))}
 return ($lines -join $nl)
}
$status.Add_Click({
 $v=Invoke-NativeRenew 'renewal-status' ([pscustomobject]@{})
 if($v){$output.Text=Describe-Lease $v;$open.Enabled=($v.lease_live -eq $true)}
})
$choose.Add_Click({
 $picker=[Windows.Forms.OpenFileDialog]::new();$picker.Title='اختر تفويض الفرع الجديد الموقّع';$picker.Filter='تفويض مراسيم (*.mrasimlease;*.lease.json)|*.mrasimlease;*.lease.json';$picker.CheckFileExists=$true;$picker.Multiselect=$false
 try{
  if($picker.ShowDialog($f) -ne [Windows.Forms.DialogResult]::OK){return}
  $path=$picker.FileName;$sha=(Get-MrasimRuntimeFileSha256 -LiteralPath $path).ToLowerInvariant()
  $v=Invoke-NativeRenew 'renewal-inspect' ([pscustomobject]@{leasePath=$path;leaseSha256=$sha})
  if($v -and $v.state -eq 'RENEWAL_VERIFIED'){
   $script:Candidate=@{leasePath=$path;leaseSha256=$sha;sequence=$v.lease_sequence}
   $output.Text=(Describe-Lease $v)+$nl+'الملف: '+[IO.Path]::GetFileName($path)+$nl+'لا تعديل قبل التأكيد.';$commit.Enabled=$true
  }else{$script:Candidate=$null;$commit.Enabled=$false}
 }catch{$script:Candidate=$null;$commit.Enabled=$false;$foot.Text='الملف غير متاح أو غير صالح.'}finally{$picker.Dispose()}
})
$commit.Add_Click({
 if(!$script:Candidate){return}
 $ask=[Windows.Forms.MessageBox]::Show($f,('تأكيد تفويض الفرع (التسلسل '+$script:Candidate.sequence+') بالبصمة التالية؟'+$nl+$script:Candidate.leaseSha256),'تأكيد التجديد',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Question)
 if($ask -ne [Windows.Forms.DialogResult]::Yes){return}
 $v=Invoke-NativeRenew 'renewal-commit' ([pscustomobject]@{leasePath=$script:Candidate.leasePath;leaseSha256=$script:Candidate.leaseSha256;confirmed=$true})
 if($v){
  $output.Text=(Describe-Lease $v)+$nl+$(if($v.worker_started){'تم تشغيل عامل المزامنة والتحقق منه. يمكن فتح مراسيم.'}else{'التفويض محفوظ. تعذر تشغيل العامل تلقائيًا؛ يمكنك فتح مراسيم لإعادة التحقق.'})
  $script:Candidate=$null;$commit.Enabled=$false;$open.Enabled=$true
 }
})
$repair.Add_Click({
 $v=Invoke-NativeRenew 'repair-inspect' ([pscustomobject]@{})
 if($v -and $v.state -eq 'LEASE_ANCHOR_REPAIR_VERIFIED'){
  $script:RepairCandidate=@{sequence=$v.lease_sequence;receiptSha256=$v.renewal_receipt_sha256}
  $output.Text='إصلاح سجل التفويض الموقّع فقط، دون تجديد أو فتح الصلاحيات.'+$nl+"التسلسل: $($v.lease_sequence)"+$nl+"بصمة الإقرار: $($v.renewal_receipt_sha256)";$repairCommit.Enabled=$true
 }
})
$repairCommit.Add_Click({
 if(!$script:RepairCandidate){return}
 $answer=[Windows.Forms.MessageBox]::Show($f,('تأكيد إكمال السجل الموقّع بالبصمة التالية دون استبدال أي بيانات؟'+$nl+$script:RepairCandidate.receiptSha256),'تأكيد إصلاح السجل',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Warning)
 if($answer -ne [Windows.Forms.DialogResult]::Yes){return}
 $v=Invoke-NativeRenew 'repair-commit' ([pscustomobject]@{sequence=$script:RepairCandidate.sequence;receiptSha256=$script:RepairCandidate.receiptSha256;confirmed=$true})
 if($v){$output.Text='تم إصلاح الإقرار الموقّع فقط. افحص حالة التفويض أو استورد تفويضًا جديدًا.';$repairCommit.Enabled=$false;$script:RepairCandidate=$null}
})
$externalRepair.Add_Click({
 $script:ExternalRepairCandidate=$null;$externalCommit.Enabled=$false;$open.Enabled=$false
 $v=Invoke-NativeRenew 'external-repair-inspect' ([pscustomobject]@{})
 if($v -and $v.state -ceq 'EXTERNAL_ANCHOR_REPAIR_VERIFIED'){
  $script:ExternalRepairCandidate=@{user=$v.user;sequence=$v.sequence;anchorSha256=$v.anchor_sha256}
  $output.Text='إصلاح سجل حساب محلي موقّع فقط؛ لا تفعيل دخول أو صلاحيات أو مزامنة.'+$nl+"معرّف الحساب: $($v.user)"+$nl+"التسلسل: $($v.sequence)"+$nl+"بصمة الإقرار: $($v.anchor_sha256)"+$nl+'لا تعديل قبل التأكيد.'
  $externalCommit.Enabled=$true
 }
})
$externalCommit.Add_Click({
 if(!$script:ExternalRepairCandidate){return}
 $candidate=$script:ExternalRepairCandidate
 $answer=[Windows.Forms.MessageBox]::Show($f,('تأكيد إكمال سجل الحساب المحلي دون استبدال البيانات أو إعادة تفعيل الحساب؟'+$nl+"الحساب: $($candidate.user)"+$nl+"التسلسل: $($candidate.sequence)"+$nl+$candidate.anchorSha256),'تأكيد إصلاح سجل الحسابات',[Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Warning)
 if($answer -ne [Windows.Forms.DialogResult]::Yes){return}
 $v=Invoke-NativeRenew 'external-repair-commit' ([pscustomobject]@{user=$candidate.user;sequence=$candidate.sequence;anchorSha256=$candidate.anchorSha256;confirmed=$true})
 $script:ExternalRepairCandidate=$null;$externalCommit.Enabled=$false;$open.Enabled=$false
 if($v -and $v.state -ceq 'EXTERNAL_ANCHOR_REPAIRED'){$output.Text='تم إصلاح سجل الحساب المحلي الموقّع فقط. لم تُفعّل الخدمات أو الحساب. افحص حالة التفويض قبل فتح مراسيم.'}
})
$open.Add_Click({
 $launch=Join-Path $script:RenewalWindows 'Launch.ps1'
 if(Test-Path -LiteralPath $launch -PathType Leaf){Start-Process "$PSHOME\powershell.exe" -ArgumentList @('-NoProfile','-STA','-WindowStyle','Hidden','-ExecutionPolicy','RemoteSigned','-File',('"'+$launch+'"')) -WindowStyle Hidden;$f.Close()}
})
$close.Add_Click({$f.Close()})
[void]$f.ShowDialog();$f.Dispose()

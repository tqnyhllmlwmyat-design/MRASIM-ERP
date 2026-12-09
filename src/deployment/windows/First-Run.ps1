param([switch]$SelfTest)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
function Write-SetupState([string]$Path,$Value){
 $tmp=$Path+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
 try{
  [IO.File]::WriteAllText($tmp,($Value|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
  if(Test-Path $Path){[IO.File]::Replace($tmp,$Path,($tmp+'.previous'));Remove-Item -LiteralPath ($tmp+'.previous') -Force -ErrorAction SilentlyContinue}else{[IO.File]::Move($tmp,$Path)}
 }finally{if(Test-Path $tmp){Remove-Item -LiteralPath $tmp -Force}}
}
function Get-SetupAddresses {
 $ips=@()
 try{
  $routes=@(Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue|Sort-Object RouteMetric)
  foreach($r in $routes){$ips+=@(Get-NetIPAddress -InterfaceIndex $r.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue|Where-Object {$_.AddressState -eq 'Preferred' -and !$_.SkipAsSource}|Select-Object -ExpandProperty IPAddress)}
  $ips+=@(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue|Where-Object {$_.AddressState -eq 'Preferred' -and !$_.SkipAsSource}|Select-Object -ExpandProperty IPAddress)
 }catch{}
 @($ips|Where-Object {$_ -notmatch '^(127\.|169\.254\.|0\.|22[4-9]\.|23\d\.|24\d\.|25\d\.)'}|Select-Object -Unique)+@('127.0.0.1')
}
function Normalize-SetupUrl([string]$value){
 $u=$null
 if(![Uri]::TryCreate($value.Trim(),[UriKind]::Absolute,[ref]$u) -or $u.Scheme -ne 'https' -or $u.UserInfo -or $u.Query -or $u.Fragment -or $value -match '[\\%\s]'){throw 'أدخل رابط HTTPS صحيحًا دون بيانات دخول.'}
 $u.AbsoluteUri.TrimEnd('/')+'/'
}
function Confirm-SetupData($v){
 if($v.kind -notin @('INSTITUTION','BRANCH') -or $v.mode -notin @('LOCAL','CLOUD','HYBRID')){throw 'اختيار غير صالح.'}
 if($v.remote){
  $v.endpoint=Normalize-SetupUrl $v.endpoint
  if($v.key -notmatch '^[a-f0-9]{64}$'){throw 'أدخل مفتاح الربط المكوّن من 64 رمزًا.'}
  if(!$v.cloudNew){return}
 }
 if(!$v.name.Trim() -or !$v.branch.Trim() -or !$v.owner.Trim() -or $v.name.Length -gt 180 -or $v.branch.Length -gt 180 -or $v.owner.Length -gt 160){throw 'أكمل بيانات المؤسسة والفرع والمالك.'}
 if($v.username -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$'){throw 'اسم المستخدم يجب أن يكون بالحروف الإنجليزية والأرقام.'}
 $n=[Text.Encoding]::UTF8.GetByteCount($v.password)
 if($n -lt 12 -or $n -gt 72 -or $v.password -cne $v.confirm){throw 'كلمة المرور وتأكيدها يجب أن يتطابقا (12–72 بايت).'}
 if(!$v.cloudNew -and !(Test-Path $v.logo -PathType Leaf)){throw 'اختر شعار المنشأة.'}
 if(!$v.cloudNew -and $v.ip -notin @(Get-SetupAddresses)){throw 'اختر عنوانًا موجودًا على الجهاز أو 127.0.0.1.'}
 if($v.mode -eq 'HYBRID'){$v.endpoint=Normalize-SetupUrl $v.endpoint;if(([Uri]$v.endpoint).Port -ne 443){throw 'رابط السحابة يجب أن يستخدم المنفذ 443.'}}
}
function Show-FirstRun($prior,[switch]$LayoutTest){
 $f=[Windows.Forms.Form]::new();$f.Text='مراسيم | معالج التشغيل الأول';$f.Size=[Drawing.Size]::new(1060,740);$f.MinimumSize=$f.Size;$f.StartPosition='CenterScreen'
 $f.RightToLeft='Yes';$f.RightToLeftLayout=$true;$f.Font=[Drawing.Font]::new('Segoe UI',11);$f.BackColor=[Drawing.Color]::FromArgb(247,249,248)
 $header=[Windows.Forms.Label]::new();$header.Text='مراسيم  |  إعداد المؤسسة والاتصال';$header.ForeColor=[Drawing.Color]::White;$header.BackColor=[Drawing.Color]::FromArgb(12,47,39);$header.Font=[Drawing.Font]::new('Segoe UI',17,[Drawing.FontStyle]::Bold);$header.TextAlign='MiddleCenter';$header.SetBounds(18,12,1005,62);$header.Anchor='Top,Left,Right';$f.Controls.Add($header)
 $rail=[Windows.Forms.Panel]::new();$rail.BackColor=[Drawing.Color]::FromArgb(21,61,52);$rail.SetBounds(778,88,245,520);$rail.Anchor='Top,Bottom,Right';$f.Controls.Add($rail)
 $railTitle=[Windows.Forms.Label]::new();$railTitle.Text='مراحل التشغيل الأول';$railTitle.ForeColor=[Drawing.Color]::White;$railTitle.Font=[Drawing.Font]::new('Segoe UI',13,[Drawing.FontStyle]::Bold);$railTitle.SetBounds(15,20,215,35);$rail.Controls.Add($railTitle)
 $railProgress=[Windows.Forms.ProgressBar]::new();$railProgress.Minimum=0;$railProgress.Maximum=5;$railProgress.Value=1;$railProgress.SetBounds(20,65,205,9);$rail.Controls.Add($railProgress)
 $railSteps=@()
 $n=0
 foreach($step in @('نوع التثبيت','الاتصال','الهوية والحساب','المراجعة والتهيئة','الدخول الموحّد')){
  $label=[Windows.Forms.Label]::new();$label.Text=('{0:00}  {1}' -f ($n+1),$step);$label.SetBounds(12,(100+$n*65),220,48);$label.TextAlign='MiddleCenter';$label.ForeColor=[Drawing.Color]::White;$rail.Controls.Add($label);$railSteps+=@($label);$n++
 }
 $pages=[Windows.Forms.TabControl]::new();$pages.Location=[Drawing.Point]::new(18,88);$pages.Size=[Drawing.Size]::new(745,520);$pages.Anchor='Top,Bottom,Left,Right';$f.Controls.Add($pages)
 foreach($title in @('نوع التثبيت','الاتصال','الهوية والحساب','المراجعة والتهيئة','الدخول الموحّد')){$p=[Windows.Forms.TabPage]::new($title);$p.AutoScroll=$true;$p.BackColor=[Drawing.Color]::White;$pages.TabPages.Add($p)}
 function TextLabel($p,$text,$y){$l=[Windows.Forms.Label]::new();$l.Text=$text;$l.SetBounds(26,$y,660,25);$p.Controls.Add($l)}
 function Field($p,$text,$y,$value='',[switch]$secret){TextLabel $p $text $y;$t=[Windows.Forms.TextBox]::new();$t.SetBounds(28,($y+27),660,29);$t.Text=$value;if($secret){$t.UseSystemPasswordChar=$true};$p.Controls.Add($t);return $t}
 function Choice($p,$text,$y,$values){TextLabel $p $text $y;$t=[Windows.Forms.ComboBox]::new();$t.DropDownStyle='DropDownList';$t.SetBounds(28,($y+27),660,30);$t.Items.AddRange([object[]]$values);$t.SelectedIndex=0;$p.Controls.Add($t);return $t}
 $kind=Choice $pages.TabPages[0] 'ما الذي تريد تهيئته؟' 30 @('مؤسسة','فرع تابع لمؤسسة قائمة')
 $mode=Choice $pages.TabPages[0] 'نمط الاتصال المطلوب' 120 @('محلي فقط','سحابي فقط','محلي وسحابي')
 $cloudNew=[Windows.Forms.CheckBox]::new();$cloudNew.Text='إنشاء مؤسسة سحابية جديدة على خادم مُجهز';$cloudNew.SetBounds(28,196,660,32);$pages.TabPages[0].Controls.Add($cloudNew)
 $hint=[Windows.Forms.Label]::new();$hint.SetBounds(28,245,660,115);$hint.Text='المؤسسة المحلية تُنشأ على هذا الجهاز. الفرع المرتبط يستورد هويته من خادم قائم؛ لا يصبح خادمًا مستقلاً تلقائيًا.';$pages.TabPages[0].Controls.Add($hint)
 $address=Choice $pages.TabPages[1] 'عنوان الشبكة المحلية (اكتشاف تلقائي)' 20 @(Get-SetupAddresses)
 $endpoint=Field $pages.TabPages[1] 'رابط مراسيم HTTPS عند الربط أو اختيار السحابة' 98 ''
 $key=Field $pages.TabPages[1] 'مفتاح الربط أو تهيئة السحابة الصادر من الخادم' 176 '' -secret
 TextLabel $pages.TabPages[1] 'الربط يحتاج اتصالاً بالخادم الموثوق. لا تُدخل كلمة مرور MySQL.' 258
 $name=Field $pages.TabPages[2] 'اسم المؤسسة' 8 ''
 $branch=Field $pages.TabPages[2] 'اسم الفرع الأول' 69 ''
 $owner=Field $pages.TabPages[2] 'اسم المالك' 130 ''
 $username=Field $pages.TabPages[2] 'اسم المستخدم' 191 'owner'
 $password=Field $pages.TabPages[2] 'كلمة المرور' 252 '' -secret
 $confirm=Field $pages.TabPages[2] 'تأكيد كلمة المرور' 313 '' -secret
 $logo=[Windows.Forms.TextBox]::new();$logo.ReadOnly=$true;$logo.SetBounds(28,380,500,28);$pages.TabPages[2].Controls.Add($logo)
 $browse=[Windows.Forms.Button]::new();$browse.Text='اختر الشعار';$browse.SetBounds(536,378,150,32);$browse.Add_Click({$d=[Windows.Forms.OpenFileDialog]::new();$d.Filter='Images (*.png;*.jpg;*.jpeg)|*.png;*.jpg;*.jpeg';try{if($d.ShowDialog() -eq 'OK'){$logo.Text=$d.FileName}}finally{$d.Dispose()}});$pages.TabPages[2].Controls.Add($browse)
 $review=[Windows.Forms.TextBox]::new();$review.Multiline=$true;$review.ReadOnly=$true;$review.SetBounds(28,25,660,315);$pages.TabPages[3].Controls.Add($review)
 TextLabel $pages.TabPages[4] 'بعد التهيئة تفتح واجهة مراسيم؛ ادخل بحسابك المعتمد.' 35
 TextLabel $pages.TabPages[4] 'لن يُنشأ حساب أو فرع جديد عند الربط بخادم قائم.' 85
 $next=[Windows.Forms.Button]::new();$next.Text='التالي';$next.SetBounds(608,627,155,43);$next.Anchor='Bottom,Right';$f.Controls.Add($next)
 $back=[Windows.Forms.Button]::new();$back.Text='السابق';$back.SetBounds(438,627,150,43);$back.Anchor='Bottom,Right';$f.Controls.Add($back)
 $cancel=[Windows.Forms.Button]::new();$cancel.Text='إلغاء';$cancel.SetBounds(22,627,120,43);$cancel.Anchor='Bottom,Left';$cancel.DialogResult='Cancel';$f.Controls.Add($cancel)
 $next.FlatStyle='Flat';$next.BackColor=[Drawing.Color]::FromArgb(21,61,52);$next.ForeColor=[Drawing.Color]::White
 foreach($b in @($back,$cancel,$browse)){$b.FlatStyle='Flat';$b.BackColor=[Drawing.Color]::White;$b.ForeColor=[Drawing.Color]::FromArgb(21,61,52)}
 $footer=[Windows.Forms.Label]::new();$footer.Text='تهيئة آمنة | لا تُحفظ كلمات المرور في سجل الإعداد';$footer.SetBounds(778,627,245,45);$footer.ForeColor=[Drawing.Color]::FromArgb(73,94,82);$footer.Anchor='Bottom,Right';$f.Controls.Add($footer)
 $state=@{value=$null;tab=0;allowed=$false}
 function Collect {
  $k=@('INSTITUTION','BRANCH')[$kind.SelectedIndex];$m=@('LOCAL','CLOUD','HYBRID')[$mode.SelectedIndex]
  $remote=($k -eq 'BRANCH' -or $m -eq 'CLOUD')
  return @{kind=$k;mode=$m;remote=$remote;cloudNew=($k -eq 'INSTITUTION' -and $m -eq 'CLOUD' -and $cloudNew.Checked);ip=[string]$address.SelectedItem;endpoint=$endpoint.Text.Trim();key=$key.Text.Trim().ToLowerInvariant();name=$name.Text.Trim();branch=$branch.Text.Trim();owner=$owner.Text.Trim();username=$username.Text.Trim();password=$password.Text;confirm=$confirm.Text;logo=$logo.Text}
 }
 function UpdatePage {
  $v=Collect;$cloudNew.Enabled=($v.kind -eq 'INSTITUTION' -and $v.mode -eq 'CLOUD' -and !$prior);$address.Enabled=!$v.remote;$endpoint.Enabled=($v.remote -or $v.mode -eq 'HYBRID');$key.Enabled=$v.remote;$back.Enabled=$state.tab -gt 0
  $railProgress.Value=$state.tab+1
  for($idx=0;$idx -lt 5;$idx++){
   $railSteps[$idx].BackColor=if($idx -eq $state.tab){[Drawing.Color]::FromArgb(46,100,80)}else{[Drawing.Color]::FromArgb(21,61,52)}
   $railSteps[$idx].Font=[Drawing.Font]::new('Segoe UI',11,$(if($idx -eq $state.tab){[Drawing.FontStyle]::Bold}else{[Drawing.FontStyle]::Regular}))
  }
  $next.Text=if($state.tab -eq 4){'بدء التهيئة'}else{'التالي'}
 }
 function MovePage([int]$n){$state.allowed=$true;$state.tab=$n;$pages.SelectedIndex=$n;$state.allowed=$false;UpdatePage}
 $pages.Add_Selecting({param($sender,$e)if(!$state.allowed -and $e.TabPageIndex -ne $state.tab){$e.Cancel=$true}})
 $kind.Add_SelectedIndexChanged({UpdatePage});$mode.Add_SelectedIndexChanged({UpdatePage});$cloudNew.Add_CheckedChanged({UpdatePage})
 $back.Add_Click({if($state.tab -gt 0){$n=$state.tab-1;if($n -eq 2 -and (Collect).remote -and !(Collect).cloudNew){$n=1};MovePage $n}})
 $next.Add_Click({
  try{
   $v=Collect
   if($state.tab -eq 2 -or ($state.tab -eq 1 -and $v.remote -and !$v.cloudNew)){
    Confirm-SetupData $v
    if($v.remote -and !$v.cloudNew){$review.Text=@('ربط جهاز بخادم قائم',"الرابط: $($v.endpoint)",'تُستورد الهوية من الخادم بعد التحقق. لا ينشأ خادم كتابة مستقل.') -join [Environment]::NewLine}
    else{$review.Text=@("المؤسسة: $($v.name)","الفرع: $($v.branch)","المالك: $($v.owner)","العنوان: $($v.ip)","النمط المطلوب: $($v.mode)",$(if($v.cloudNew){'تهيئة مؤسسة جديدة على قاعدة سحابية فارغة.'}else{'يبدأ التشغيل محليًا. السحابة لا تُفعّل قبل اعتماد الربط.'})) -join [Environment]::NewLine}
   }
   if($state.tab -eq 4){Confirm-SetupData $v;$state.value=$v;$f.DialogResult='OK';$f.Close();return}
   $n=$state.tab+1;if($n -eq 2 -and $v.remote -and !$v.cloudNew){$n=3};MovePage $n
  }catch{[void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'مراسيم')}
 })
 if($prior){
  $kind.SelectedIndex=if($prior.kind -eq 'BRANCH'){1}else{0}
  $mode.SelectedIndex=[array]::IndexOf(@('LOCAL','CLOUD','HYBRID'),[string]$prior.mode)
  $endpoint.Text=[string]$prior.endpoint;$name.Text=[string]$prior.name;$branch.Text=[string]$prior.branch;$owner.Text=[string]$prior.owner;$username.Text=[string]$prior.username;$logo.Text=[string]$prior.logo
  if($address.Items.Contains([string]$prior.ip)){$address.SelectedItem=[string]$prior.ip}
  $cloudNew.Checked=[bool]$prior.cloudNew;$cloudNew.Enabled=$false
  $kind.Enabled=$false;$mode.Enabled=$false
  foreach($control in @($endpoint,$name,$branch,$owner,$username,$logo)){$control.ReadOnly=$true}
  if(!$prior.remote){$browse.Enabled=$false}
 }
 UpdatePage
 if($LayoutTest){try{$f.PerformLayout();if($pages.TabPages.Count -ne 5 -or $railSteps.Count -ne 5 -or $railProgress.Value -ne 1){throw 'Wizard layout invalid'};MovePage 4;if($railProgress.Value -ne 5 -or $next.Text -ne 'بدء التهيئة'){throw 'Wizard step progression failed'};return $true}finally{$f.Dispose()}}
 try{if($f.ShowDialog() -ne 'OK'){return $null};return $state.value}finally{$f.Dispose()}
}
if($SelfTest){
 $ips=@(Get-SetupAddresses);if($ips -notcontains '127.0.0.1'){throw 'Address fallback failed'}
 $v=@{kind='BRANCH';mode='CLOUD';remote=$true;endpoint='https://example.invalid/mrasim';key=('a'*64)}
 Confirm-SetupData $v
 if($v.endpoint -ne 'https://example.invalid/mrasim/'){throw 'URL normalization failed'}
 $bad=$v.Clone();$bad.endpoint='http://example.invalid/';$rejected=$false;try{Confirm-SetupData $bad}catch{$rejected=$true};if(!$rejected){throw 'Insecure URL accepted'}
 $p=Join-Path $env:TEMP ('mrasim-state-'+[guid]::NewGuid().ToString('N')+'.json')
 try{Write-SetupState $p @{phase='started'};Write-SetupState $p @{phase='resumed'};if((Get-Content -Raw $p|ConvertFrom-Json).phase -ne 'resumed'){throw 'Atomic journal failed'}}finally{Remove-Item $p -ErrorAction SilentlyContinue}
 if(!(Show-FirstRun $null -LayoutTest)){throw 'Wizard control construction failed'}
 Write-Output 'First-run validation, journal and five-step layout checks passed'
}

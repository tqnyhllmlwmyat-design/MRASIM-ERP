param([string]$CloseEvent, [switch]$SelfTest)

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\Runtime-NativePowerShell.ps1"
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase

$imagePath = Join-Path $PSScriptRoot '..\..\public\assets\mrasim-startup.png'
$bitmap = [Windows.Media.Imaging.BitmapImage]::new()
$bitmap.BeginInit()
$bitmap.CacheOption = [Windows.Media.Imaging.BitmapCacheOption]::OnLoad
$bitmap.UriSource = [Uri]::new((Resolve-Path -LiteralPath $imagePath).Path)
$bitmap.EndInit()
$bitmap.Freeze()

$window = [Windows.Window]::new()
$window.WindowStyle = [Windows.WindowStyle]::None
$window.AllowsTransparency = $true
$window.Background = [Windows.Media.Brushes]::Transparent
$window.WindowStartupLocation = [Windows.WindowStartupLocation]::CenterScreen
$window.SizeToContent = [Windows.SizeToContent]::WidthAndHeight
$window.ResizeMode = [Windows.ResizeMode]::NoResize
$window.Title = 'مراسيم'
$window.ShowInTaskbar = $false
$window.ShowActivated = $false
$window.Topmost = $true

$layout = [Windows.Controls.StackPanel]::new()
$layout.Margin = [Windows.Thickness]::new(10)
$image = [Windows.Controls.Image]::new()
$extent = [Math]::Min(390, [Math]::Max(145, [Windows.SystemParameters]::WorkArea.Height * 0.64))
$image.Width = $extent
$image.Height = $extent
$image.Source = $bitmap
$image.Stretch = [Windows.Media.Stretch]::Uniform
[void]$layout.Children.Add($image)

$message = [Windows.Controls.TextBlock]::new()
$message.Text = 'جاري التحميل'
$message.FlowDirection = [Windows.FlowDirection]::RightToLeft
$message.TextAlignment = [Windows.TextAlignment]::Center
$message.FontFamily = [Windows.Media.FontFamily]::new('Segoe UI')
$message.FontSize = 24
$message.FontWeight = [Windows.FontWeights]::SemiBold
$message.Foreground = [Windows.Media.SolidColorBrush]::new([Windows.Media.ColorConverter]::ConvertFromString('#FFF0C8'))
$message.Margin = [Windows.Thickness]::new(0,4,0,10)
$shadow = [Windows.Media.Effects.DropShadowEffect]::new()
$shadow.Color = [Windows.Media.Colors]::Black
$shadow.Opacity = 0.9
$shadow.BlurRadius = 9
$shadow.ShadowDepth = 2
$message.Effect = $shadow
[void]$layout.Children.Add($message)
$window.Content = $layout

if ($SelfTest) {
    $pixels = [Windows.Media.Imaging.FormatConvertedBitmap]::new($bitmap, [Windows.Media.PixelFormats]::Bgra32, $null, 0)
    $corner = [byte[]]::new(4)
    $pixels.CopyPixels([Windows.Int32Rect]::new(0,0,1,1), $corner, 4, 0)
    if ($corner[3] -ne 0 -or !$window.AllowsTransparency -or $layout.Children.Count -ne 2 -or $message.Text -ne 'جاري التحميل') {
        throw 'Splash branding or transparency validation failed'
    }
    Write-Output 'PASS transparent MRASIM splash, packaged PNG, and Arabic loading label'
    return
}

$signal = [Threading.EventWaitHandle]::OpenExisting($CloseEvent)
$elapsed = [Diagnostics.Stopwatch]::StartNew()
$timer = [Windows.Threading.DispatcherTimer]::new()
$timer.Interval = [TimeSpan]::FromMilliseconds(100)
$timer.Add_Tick({
    if (($elapsed.ElapsedMilliseconds -ge 1000 -and $signal.WaitOne(0)) -or $elapsed.Elapsed.TotalSeconds -ge 150) {
        $window.Close()
    }
})
try {
    $timer.Start()
    [void]$window.ShowDialog()
} finally {
    $timer.Stop()
    $signal.Dispose()
}

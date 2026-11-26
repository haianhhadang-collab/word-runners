# Build APK Word Runners.
# Thư mục dự án có dấu tiếng Việt nên Gradle wrapper không chạy trực tiếp được;
# script tạm gán một ổ đĩa ảo (subst) để có đường dẫn không dấu, build xong thì gỡ.
# Dùng ổ R/Q/P riêng cho dự án này (dự án khác trên máy đang dùng W) để Gradle không lẫn hai dự án.
$ErrorActionPreference = "Continue"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$letter = @("R:", "Q:", "P:") | Where-Object { -not (Test-Path "$_\") } | Select-Object -First 1
if (-not $letter) { throw "Khong con o dia trong de gan tam." }
subst $letter $here
try {
    Push-Location "$letter\android"
    .\gradlew.bat assembleDebug --console=plain --no-watch-fs
    if ($LASTEXITCODE -ne 0) { throw "Build loi." }
    Pop-Location
    $out = Join-Path (Split-Path -Parent $here) "WordRunners-debug.apk"
    Copy-Item "$here\android\app\build\outputs\apk\debug\app-debug.apk" $out -Force
    Write-Host "Xong: $out"
} finally {
    if ((Get-Location).Path -like "$letter*") { Pop-Location }
    subst $letter /D
}

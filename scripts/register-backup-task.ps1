# ============================================================
# Register-JurnalSahamBackup.ps1
# Mendaftarkan Task Scheduler Windows untuk auto-backup Jurnal Saham IDX
# Jalankan PowerShell sebagai Administrator:
#   powershell -ExecutionPolicy Bypass -File scripts\register-backup-task.ps1
# ============================================================

$TaskName = "JurnalSahamIDXDailyBackup"
$ProjectDir = "D:\MEGA\HRD\JURNAL SAHAM"
$NodePath = (Get-Command node).Source
if (-not $NodePath) {
  $NodePath = "C:\Program Files\nodejs\node.exe"
}
$ScriptPath = "$ProjectDir\scripts\backup.mjs"
$EnvFile = "$ProjectDir\.env.backup"

if (-not (Test-Path $EnvFile)) {
  Write-Host "PERINGATAN: File $EnvFile belum ada! Buat file .env.backup terlebih dahulu." -ForegroundColor Yellow
}

$ActionArgs = "--env-file=`"$EnvFile`" `"$ScriptPath`""
$Action = New-ScheduledTaskAction -Execute $NodePath -Argument $ActionArgs -WorkingDir $ProjectDir
$Trigger = New-ScheduledTaskTrigger -Daily -At "23:30"
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

# Hapus jika sudah ada
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue

# Daftarkan
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "Auto-backup Jurnal Saham IDX harian ke folder lokal" -Force

Write-Host "Task Scheduler '$TaskName' berhasil didaftarkan! Berjalan tiap hari pukul 23:30." -ForegroundColor Green

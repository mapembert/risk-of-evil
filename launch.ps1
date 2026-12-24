# Risk of Evil launcher: starts the game server and a Cloudflare tunnel, then shows the share link.
# Closing the window (or pressing Stop) shuts both down. "Restart game" restarts only the game server,
# so the Cloudflare link stays the same (players just get reconnected).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$root = $PSScriptRoot
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
if (-not (Test-Path $cf)) { $c = Get-Command cloudflared -ErrorAction SilentlyContinue; if ($c) { $cf = $c.Source } }

function Test-Port { try { $t = New-Object Net.Sockets.TcpClient; $t.Connect('127.0.0.1', 3000); $t.Close(); $true } catch { $false } }

# --- the game server (reuse one that is already running) ---
function Start-GameServer {
  $env:PORT = '3000'
  Start-Process node -ArgumentList 'server.js' -WorkingDirectory $root -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logDir 'server.log') -RedirectStandardError (Join-Path $logDir 'server-err.log')
}
$script:server = $null
if (-not (Test-Port)) { $script:server = Start-GameServer }

# --- the tunnel (cloudflared writes its link to stderr) ---
$tunnel = $null
$cfLog = Join-Path $logDir 'tunnel.log'
if (Test-Path $cf) {
  Remove-Item $cfLog -ErrorAction SilentlyContinue
  $tunnel = Start-Process $cf -ArgumentList 'tunnel', '--url', 'http://localhost:3000' -WindowStyle Hidden -PassThru `
    -RedirectStandardError $cfLog -RedirectStandardOutput (Join-Path $logDir 'tunnel-out.log')
}

# --- the window ---
$form = New-Object Windows.Forms.Form
$form.Text = 'Risk of Evil server'; $form.Size = New-Object Drawing.Size(660, 300)
$form.StartPosition = 'CenterScreen'; $form.FormBorderStyle = 'FixedDialog'; $form.MaximizeBox = $false
$form.BackColor = [Drawing.Color]::FromArgb(24, 12, 20); $form.ForeColor = [Drawing.Color]::White
$ico = Join-Path $root 'public\revil.ico'; if (Test-Path $ico) { $form.Icon = New-Object Drawing.Icon($ico) }
$font = New-Object Drawing.Font('Segoe UI', 10)

$status = New-Object Windows.Forms.Label
$status.Location = '16,12'; $status.Size = '620,22'; $status.Font = $font; $status.Text = 'Starting the server...'
$form.Controls.Add($status)

$link = New-Object Windows.Forms.TextBox
$link.Location = '16,42'; $link.Size = '612,30'; $link.ReadOnly = $true
$link.Font = New-Object Drawing.Font('Consolas', 12); $link.Text = 'waiting for Cloudflare...'
$form.Controls.Add($link)

$local = New-Object Windows.Forms.Label
$local.Location = '16,80'; $local.Size = '620,40'; $local.Font = $font
$local.ForeColor = [Drawing.Color]::FromArgb(200, 180, 200)
$local.Text = 'On this PC: http://localhost:3000'
$form.Controls.Add($local)

function New-Btn($text, $x, $y = 140) {
  $b = New-Object Windows.Forms.Button
  $b.Text = $text; $b.Location = New-Object Drawing.Point($x, $y); $b.Size = '150,40'; $b.Font = $font
  $b.FlatStyle = 'Flat'; $b.BackColor = [Drawing.Color]::FromArgb(70, 20, 40)
  $form.Controls.Add($b); $b
}
$copy = New-Btn 'Copy link' 16
$open = New-Btn 'Open game' 172
$restart = New-Btn 'Restart game' 328
$stop = New-Btn 'Stop server' 484
$clearHof = New-Btn 'Clear leaderboards' 16 196
$clearHof.ForeColor = [Drawing.Color]::FromArgb(255, 170, 150)
$copy.Enabled = $false

$script:url = $null
$copy.Add_Click({ if ($script:url) { [Windows.Forms.Clipboard]::SetText($script:url); $status.Text = 'Link copied - paste it to your friends.' } })
$open.Add_Click({ Start-Process 'http://localhost:3000' })
$stop.Add_Click({ $form.Close() })
# Restart only the game server (to pick up code changes); the tunnel and its link keep running.
$restart.Add_Click({
  $restart.Enabled = $false
  $status.Text = 'Restarting the game server (the link stays the same)...'; $form.Refresh()
  $ids = @()
  if ($script:server -and -not $script:server.HasExited) { $ids += $script:server.Id }
  try { $ids += @(Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction Stop | ForEach-Object { $_.OwningProcess }) } catch {}
  foreach ($id in ($ids | Select-Object -Unique)) { try { Stop-Process -Id $id -Force -ErrorAction Stop } catch {} }
  for ($i = 0; $i -lt 20 -and (Test-Port); $i++) { Start-Sleep -Milliseconds 250 }
  try { $script:server = Start-GameServer } catch { $status.Text = 'Could not start the server: ' + $_.Exception.Message }
  $script:restartedAt = Get-Date
  $restart.Enabled = $true
})

# Wipe the Hall of Fame (profiles, achievements and run history are kept). A copy goes to data\backups first.
$clearHof.Add_Click({
  $ans = [Windows.Forms.MessageBox]::Show($form,
    "Clear the Hall of Fame for everyone?`n`nDeepest stage, fastest to stage 6 and most kills all start over. Profiles, achievements and run history are kept, and a backup copy is saved in data\backups.",
    'Clear leaderboards', 'YesNo', 'Warning', 'Button2')
  if ($ans -ne 'Yes') { return }
  $data = Join-Path $root 'data'
  try {
    if (Test-Port) {
      $key = (Get-Content (Join-Path $data 'admin.key') -Raw).Trim()
      $r = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3000/admin/clear-hof' -Headers @{ 'x-admin-key' = $key } -TimeoutSec 5
      $status.Text = "Leaderboards cleared ($($r.cleared) entries). A backup is in data\backups."
    } else {
      # server is off: clear the file directly (an empty board, so it is not re-filled from personal records)
      $f = Join-Path $data 'hof.json'; $bk = Join-Path $data 'backups'
      New-Item -ItemType Directory -Force $bk | Out-Null
      if (Test-Path $f) { Copy-Item $f (Join-Path $bk ('hof-cleared-' + (Get-Date -Format 'yyyy-MM-dd-HH-mm-ss') + '.json')) }
      $ms = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      [IO.File]::WriteAllText($f, '{"v":1,"cleared":' + $ms + ',"boards":{"stage":{},"t6":{},"kills":{}}}')
      $status.Text = 'Leaderboards cleared. A backup is in data\backups.'
    }
  } catch { $status.Text = 'Could not clear the leaderboards: ' + $_.Exception.Message }
  $script:holdUntil = (Get-Date).AddSeconds(6)
})

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 500
$script:ticks = 0
$timer.Add_Tick({
  $script:ticks++
  if ($script:holdUntil -and (Get-Date) -lt $script:holdUntil) { return } # keep a message on screen for a moment
  $up = Test-Port
  if (-not $tunnel) {
    $link.Text = 'cloudflared not found - only local play'
    $status.Text = if ($up) { 'Server running (no tunnel).' } else { 'Starting the server...' }
    return
  }
  if (-not $script:url -and (Test-Path $cfLog)) {
    $m = Select-String -Path $cfLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) {
      $script:url = $m.Matches[0].Value
      $link.Text = $script:url; $copy.Enabled = $true
      [Windows.Forms.Clipboard]::SetText($script:url)
    }
  }
  if ($tunnel.HasExited) { $status.Text = 'The tunnel stopped. Close this window and launch again.'; return }
  if ($script:restartedAt -and ((Get-Date) - $script:restartedAt).TotalSeconds -lt 4) {
    if ($up) { $status.Text = 'Game server restarted - same link. Players reconnect automatically.' }; return
  }
  if ($script:server -and $script:server.HasExited) { $status.Text = 'The server stopped - see logs\server-err.log'; return }
  if ($script:url -and $up) { $status.Text = 'Running! Link copied to clipboard. Keep this window open.' }
  elseif ($script:ticks -gt 60 -and -not $script:url) { $status.Text = 'Still waiting for Cloudflare (check your internet)...' }
  else { $status.Text = if ($up) { 'Server up, opening the tunnel...' } else { 'Starting the server...' } }
})
$timer.Start()

$form.Add_FormClosing({
  $timer.Stop()
  foreach ($p in @($tunnel, $script:server)) { if ($p -and -not $p.HasExited) { try { Stop-Process -Id $p.Id -Force } catch {} } }
})
[void]$form.ShowDialog()

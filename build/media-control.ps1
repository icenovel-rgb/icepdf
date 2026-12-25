# ICEPDF music controller helper. ASCII only (Windows PowerShell 5.1 reads BOM-less files as ANSI).
# Talks to Windows "Global System Media Transport Controls": no network, no files written.
# stdin : one JSON command per line {"cmd":"toggle|next|prev|launch","id":"<app id>"}; EOF = exit
# stdout: one JSON message per line (state / apps / art), UTF-8
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$stdout = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$stdout.AutoFlush = $true

function Send($obj) { $stdout.WriteLine((ConvertTo-Json -InputObject $obj -Compress -Depth 5)) }

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1'
})[0]
function Await($op, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $task.Wait(3000)) { throw 'timeout' }
  $task.Result
}

[void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType]
$manager = Await ($managerType::RequestAsync()) $managerType

# PowerShell cannot bind WinRT objects to this overload by itself, so call it through reflection
$asRead = ([System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IInputStream'
})[0]
$ART_MAX = 2500000

function Read-Art($props) {
  if ($null -eq $props.Thumbnail) { return $null }
  $ras = Await ($props.Thumbnail.OpenReadAsync()) $streamType
  $net = $null
  $mem = New-Object System.IO.MemoryStream
  try {
    $net = $asRead.Invoke($null, @($ras))
    $net.CopyTo($mem)
    if ($mem.Length -eq 0 -or $mem.Length -gt $ART_MAX) { return $null }
    $bytes = $mem.ToArray()
    $mime = if ($bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { 'image/png' } else { 'image/jpeg' }
    return @{ data = [Convert]::ToBase64String($bytes); mime = $mime }
  } finally {
    if ($net) { $net.Dispose() }
    $mem.Dispose()
  }
}

$launchable = @{}
try {
  $apps = @(Get-StartApps | Where-Object { $_.Name -match 'Apple Music|YouTube Music|Spotify|Melon|FLO|VIBE|TIDAL' } | ForEach-Object {
    $launchable[$_.AppID] = $true
    @{ id = $_.AppID; name = $_.Name }
  })
  Send @{ type = 'apps'; apps = $apps }
} catch { }

$lastState = ''
# session id -> @{ track; tries } ; the cover often arrives a little after the title
$art = @{}
$ART_TRIES = 6

function Publish {
  $list = @()
  foreach ($s in @($manager.GetSessions())) {
    try {
      $id = $s.SourceAppUserModelId
      $info = $s.GetPlaybackInfo()
      $c = $info.Controls
      $props = Await ($s.TryGetMediaPropertiesAsync()) $propsType
      $list += @{
        id = $id; title = $props.Title; artist = $props.Artist; album = $props.AlbumTitle
        playing = ($info.PlaybackStatus.ToString() -eq 'Playing')
        canToggle = [bool]($c.IsPlayPauseToggleEnabled -or $c.IsPlayEnabled -or $c.IsPauseEnabled)
        canNext = [bool]$c.IsNextEnabled; canPrev = [bool]$c.IsPreviousEnabled
      }
      $track = "$($props.Title)|$($props.Artist)|$($props.AlbumTitle)"
      if (-not $art.ContainsKey($id) -or $art[$id].track -ne $track) {
        $art[$id] = @{ track = $track; tries = $ART_TRIES }
        Send @{ type = 'art'; id = $id; data = $null }
      }
      if ($art[$id].tries -gt 0) {
        $art[$id].tries--
        $img = $null
        try { $img = Read-Art $props } catch { }
        if ($img) {
          $art[$id].tries = 0
          Send @{ type = 'art'; id = $id; data = $img.data; mime = $img.mime }
        }
      }
    } catch { }
  }
  $state = ConvertTo-Json -InputObject @{ type = 'state'; sessions = $list } -Compress -Depth 5
  if ($state -ne $script:lastState) {
    $script:lastState = $state
    $stdout.WriteLine($state)
  }
}

function Invoke-Command2($m) {
  if ($m.cmd -eq 'launch') {
    if ($launchable.ContainsKey([string]$m.id)) { Start-Process explorer.exe "shell:AppsFolder\$($m.id)" }
    return
  }
  foreach ($s in @($manager.GetSessions())) {
    if ($s.SourceAppUserModelId -ne $m.id) { continue }
    switch ($m.cmd) {
      'toggle' {
        if ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing') { [void](Await ($s.TryPauseAsync()) ([bool])) }
        else { [void](Await ($s.TryPlayAsync()) ([bool])) }
      }
      'next' { [void](Await ($s.TrySkipNextAsync()) ([bool])) }
      'prev' { [void](Await ($s.TrySkipPreviousAsync()) ([bool])) }
    }
    return
  }
}

$read = $stdin.ReadLineAsync()
while ($true) {
  try { Publish } catch { }
  if ($read.Wait(1000)) {
    $line = $read.Result
    if ($null -eq $line) { break }
    try { Invoke-Command2 (ConvertFrom-Json $line) } catch { }
    $read = $stdin.ReadLineAsync()
    Start-Sleep -Milliseconds 150
  }
}

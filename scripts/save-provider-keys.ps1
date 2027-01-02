$ErrorActionPreference = 'Stop'
$envPath = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
$temp = $envPath + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
try {
    $updates = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $names = @('GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY')
    $values = @{}
    foreach ($name in $names) {
        $value = [string]$updates.$name
        if (!$value) { continue }
        if ($value.Length -gt 512 -or $value -notmatch '^[A-Za-z0-9_.-]+$') { throw 'Invalid key' }
        $values[$name] = $value
    }
    if (!$values.Count) { throw 'No keys' }
    $content = if ([IO.File]::Exists($envPath)) { [IO.File]::ReadAllText($envPath) } else { '' }
    foreach ($name in $names) {
        if (!$values.ContainsKey($name)) { continue }
        $content = [regex]::Replace($content, '(?m)^\s*' + $name + '\s*=.*(?:\r?\n|$)', '')
        if ($content.Length -gt 0 -and !$content.EndsWith("`n")) { $content += "`r`n" }
        $content += $name + '=' + $values[$name] + "`r`n"
    }
    $stream = [IO.File]::Open($temp, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $stream.Close()
    $security = New-Object System.Security.AccessControl.FileSecurity
    $security.SetAccessRuleProtection($true, $false)
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $system = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
    foreach ($sid in @($identity, $system)) {
        $security.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'Allow')))
    }
    [IO.File]::SetAccessControl($temp, $security)
    [IO.File]::WriteAllText($temp, $content, (New-Object System.Text.UTF8Encoding($false)))
    if ([IO.File]::Exists($envPath)) { [IO.File]::Replace($temp, $envPath, $null) }
    else { [IO.File]::Move($temp, $envPath) }
} catch { exit 1 } finally {
    if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $root '.env'
$names = @('GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY')
$existing = if ([IO.File]::Exists($envPath)) { [IO.File]::ReadAllText($envPath) } else { '' }

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Astra - Chaves de API'
$form.ClientSize = New-Object System.Drawing.Size(460, 295)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.Font = New-Object System.Drawing.Font('Segoe UI', 10)

$intro = New-Object System.Windows.Forms.Label
$intro.Text = 'Digite as chaves que deseja cadastrar. Campos vazios mantêm o valor atual.'
$intro.Location = New-Object System.Drawing.Point(18, 14)
$intro.Size = New-Object System.Drawing.Size(420, 40)
$form.Controls.Add($intro)

$boxes = @{}
for ($i = 0; $i -lt $names.Count; $i++) {
    $name = $names[$i]
    $label = New-Object System.Windows.Forms.Label
    $configured = [regex]::IsMatch($existing, '(?m)^\s*' + $name + '\s*=\s*[^\s\r\n]+')
    $label.Text = @('Gemini', 'Groq', 'OpenRouter')[$i] + $(if ($configured) { ' (cadastrada)' } else { '' })
    $label.Location = New-Object System.Drawing.Point(18, (58 + 58 * $i))
    $label.Size = New-Object System.Drawing.Size(420, 22)
    $form.Controls.Add($label)
    $box = New-Object System.Windows.Forms.TextBox
    $box.Location = New-Object System.Drawing.Point(18, (80 + 58 * $i))
    $box.Size = New-Object System.Drawing.Size(420, 25)
    $box.UseSystemPasswordChar = $true
    $box.MaxLength = 512
    $form.Controls.Add($box)
    $boxes[$name] = $box
}

$save = New-Object System.Windows.Forms.Button
$save.Text = 'Salvar chaves'
$save.Location = New-Object System.Drawing.Point(260, 247)
$save.Size = New-Object System.Drawing.Size(178, 32)
$form.Controls.Add($save)
$form.AcceptButton = $save
$save.Add_Click({
    $updates = @{}
    foreach ($name in $names) {
        $value = $boxes[$name].Text.Trim()
        if (!$value) { continue }
        if ($value -notmatch '^[A-Za-z0-9_.-]+$') {
            [System.Windows.Forms.MessageBox]::Show('Confira o formato da chave informada.', 'Astra') | Out-Null
            return
        }
        $updates[$name] = $value
    }
    if ($updates.Count -eq 0) {
        [System.Windows.Forms.MessageBox]::Show('Informe pelo menos uma chave.', 'Astra') | Out-Null
        return
    }
    $temp = $envPath + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
    try {
        $content = if ([IO.File]::Exists($envPath)) { [IO.File]::ReadAllText($envPath) } else { '' }
        foreach ($name in $names) {
            if (!$updates.ContainsKey($name)) { continue }
            $pattern = '(?m)^\s*' + $name + '\s*=.*(?:\r?\n|$)'
            $content = [regex]::Replace($content, $pattern, '')
            if ($content.Length -gt 0 -and !$content.EndsWith("`n")) { $content += "`r`n" }
            $content += $name + '=' + $updates[$name] + "`r`n"
        }
        $stream = [IO.File]::Open($temp, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        $stream.Close()
        $security = New-Object System.Security.AccessControl.FileSecurity
        $security.SetAccessRuleProtection($true, $false)
        $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
        $system = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
        foreach ($sid in @($identity, $system)) {
            $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'Allow')
            $security.AddAccessRule($rule)
        }
        [IO.File]::SetAccessControl($temp, $security)
        [IO.File]::WriteAllText($temp, $content, (New-Object System.Text.UTF8Encoding($false)))
        if ([IO.File]::Exists($envPath)) { [IO.File]::Replace($temp, $envPath, $null) }
        else { [IO.File]::Move($temp, $envPath) }
        foreach ($name in $names) { $boxes[$name].Clear() }
        [System.Windows.Forms.MessageBox]::Show('Chaves salvas no arquivo local .env. Nenhuma API foi chamada.', 'Astra') | Out-Null
        $form.Close()
    } catch {
        [System.Windows.Forms.MessageBox]::Show('Não foi possível salvar as chaves. Verifique as permissões da pasta.', 'Astra') | Out-Null
    } finally {
        if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
    }
})
[void]$form.ShowDialog()
$form.Dispose()

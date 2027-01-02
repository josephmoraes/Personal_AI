Option Explicit
Dim shell, fso, folder, nodePath, launcher, result, args
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
nodePath = shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
launcher = fso.BuildPath(folder, "scripts\open-local-dashboard.js")
If Not fso.FileExists(nodePath) Then
  MsgBox "Node.js não encontrado em " & nodePath, 16, "Astra"
  WScript.Quit 1
End If
args = ""
If WScript.Arguments.Count > 0 Then
  If WScript.Arguments(0) = "--background" Then args = " --background"
End If
result = shell.Run("""" & nodePath & """ """ & launcher & """" & args, 0, True)
If result <> 0 Then
  MsgBox "Não foi possível abrir o Astra. Consulte o log em " & fso.BuildPath(folder, ".runtime\local-dashboard.log"), 16, "Astra"
End If

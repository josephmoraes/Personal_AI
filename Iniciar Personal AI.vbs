Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
launcher = fso.BuildPath(folder, "scripts\app-launcher.js")
shell.Run """C:\Program Files\nodejs\node.exe"" """ & launcher & """", 0, False

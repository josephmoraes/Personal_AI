Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
startup = shell.SpecialFolders("Startup")
shortcutPath = fso.BuildPath(startup, "Personal AI Service.lnk")
Set shortcut = shell.CreateShortcut(shortcutPath)
shortcut.TargetPath = "wscript.exe"
shortcut.Arguments = """" & fso.BuildPath(folder, "Personal AI Service.vbs") & """"
shortcut.WorkingDirectory = folder
shortcut.Description = "Inicia e supervisiona o Personal AI"
shortcut.Save
MsgBox "Personal AI configurado para iniciar automaticamente com o Windows.", 64, "Personal AI"

' Inicia a plataforma de espanhol sem abrir janela e abre o navegador.
' Se o servidor já estiver rodando, só abre o navegador.
Option Explicit
Dim sh, fso, pasta, porta, url, http, rodando, i
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
pasta = fso.GetParentFolderName(WScript.ScriptFullName)
porta = "47821"
url = "http://127.0.0.1:" & porta & "/"

Function Respondendo()
  On Error Resume Next
  Dim h
  Set h = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  h.setTimeouts 1000, 1000, 1000, 1000
  h.open "GET", url & "api/saude", False
  h.send
  Respondendo = (Err.Number = 0 And h.status = 200)
  Err.Clear
End Function

rodando = Respondendo()
If Not rodando Then
  If Not fso.FolderExists(pasta & "\logs") Then fso.CreateFolder(pasta & "\logs")
  ' cmd /c só para redirecionar o log; janela oculta (0)
  sh.Run "cmd /c cd /d """ & pasta & """ && node app\servidor.mjs >> logs\servidor.log 2>&1", 0, False
  For i = 1 To 40
    WScript.Sleep 250
    If Respondendo() Then Exit For
  Next
  If Not Respondendo() Then
    MsgBox "O servidor não respondeu. Veja " & pasta & "\logs\servidor.log", 48, "Español"
    WScript.Quit 1
  End If
End If
sh.Run url

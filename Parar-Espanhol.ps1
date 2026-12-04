# Para o servidor da plataforma de espanhol (porta 47821).
$porta = 47821
$p = (Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue).OwningProcess | Select-Object -First 1
if (-not $p) { Write-Output "O servidor não estava rodando."; exit 0 }
$proc = Get-Process -Id $p -ErrorAction SilentlyContinue
if ($proc -and $proc.ProcessName -ne 'node') {
  Write-Output "A porta $porta está com outro programa ($($proc.ProcessName)); nada foi parado."
  exit 1
}
# /T encerra também o claude.exe filho, se houver uma geração em andamento.
# Se o taskkill falhar (ex.: WMI com defeito), usa o Stop-Process.
taskkill /PID $p /T /F 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800
if (Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue) {
  Write-Output "Não consegui parar o servidor (processo $p). Feche pelo Gerenciador de Tarefas (node.exe)."
  exit 1
}
Write-Output "Servidor parado (processo $p)."

# Para o servidor da plataforma de espanhol (porta 47821).
$porta = 47821
$p = (Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue).OwningProcess
if ($p) {
  $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
  if ($proc -and $proc.ProcessName -eq 'node') {
    Stop-Process -Id $p
    Write-Output "Servidor parado (processo $p)."
  } else {
    Write-Output "A porta $porta está com outro programa ($($proc.ProcessName)); nada foi parado."
  }
} else {
  Write-Output "O servidor não estava rodando."
}

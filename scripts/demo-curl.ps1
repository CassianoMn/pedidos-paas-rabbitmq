# Comandos PowerShell prontos para a Demonstração ao Vivo (Seminário 2)
# Ajuste $BaseUrl para a URL do Render quando apresentar em nuvem:
$BaseUrl = "http://localhost:3000"

Write-Host "=== CENA 1: Saúde da API e Topologia RabbitMQ ===" -ForegroundColor Cyan
Invoke-RestMethod -Uri "$BaseUrl/api/health" -Method Get | ConvertTo-Json -Depth 5

Write-Host "`n=== CENA 2: Fluxo Feliz Assíncrono (202 Accepted) ===" -ForegroundColor Green
$pedidoFeliz = @{
    cliente = @{ nome = "Cassiano Menezes"; email = "cassiano@pedidos-demo.dev" }
    itens   = @(@{ produto = "Teclado Mecânico"; quantidade = 1; precoUnitario = 349.90 })
} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri "$BaseUrl/api/pedidos" -Method Post -ContentType "application/json" -Body $pedidoFeliz | ConvertTo-Json -Depth 4

Write-Host "`n=== CENA 3: Rajada de 25 pedidos (Pico / Worker offline) ===" -ForegroundColor Yellow
$lote = @{ quantidade = 25; incluirFalhas = 0 } | ConvertTo-Json
Invoke-RestMethod -Uri "$BaseUrl/api/pedidos/lote" -Method Post -ContentType "application/json" -Body $lote | ConvertTo-Json -Depth 3

Write-Host "`n=== CENA 4: Falha Controlada -> DLQ ===" -ForegroundColor Red
$pedidoFalha = @{
    cliente      = @{ nome = "Teste DLQ"; email = "luiz@pedidos-demo.dev" }
    itens        = @(@{ produto = "Item Falha Controlada"; quantidade = 1; precoUnitario = 99.90 })
    simularFalha = $true
    motivoFalha  = "Falha simulada na Cena 4"
} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri "$BaseUrl/api/pedidos" -Method Post -ContentType "application/json" -Body $pedidoFalha | ConvertTo-Json -Depth 4

Start-Sleep -Seconds 3
Write-Host "`n=== Inspecionando pedidos.dlq ===" -ForegroundColor Magenta
Invoke-RestMethod -Uri "$BaseUrl/api/dlq/peek?limit=5" -Method Get | ConvertTo-Json -Depth 6

param(
    [string]$BaseUrl = 'http://127.0.0.1:4000/api',
    [string]$AdminEmail = $env:ADMIN_EMAIL,
    [string]$AdminPassword = $env:ADMIN_PASSWORD
)

if ([string]::IsNullOrWhiteSpace($AdminEmail)) { $AdminEmail = 'admin@claimback.local' }
if ([string]::IsNullOrWhiteSpace($AdminPassword)) { $AdminPassword = 'AdminPass123' }

$health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/health"
if (-not $health.success) { throw 'Health check failed' }

$loginBody = @{ email = $AdminEmail; password = $AdminPassword } | ConvertTo-Json -Compress
$admin = Invoke-RestMethod -Method Post -Uri "$BaseUrl/auth/login" -ContentType 'application/json' -Body $loginBody
$headers = @{ Authorization = "Bearer $($admin.data.token)" }
$dashboard = Invoke-RestMethod -Method Get -Uri "$BaseUrl/admin/dashboard" -Headers $headers
if (-not $dashboard.success) { throw 'Administrator dashboard failed' }

Write-Output "Health: operational"
Write-Output "Admin login: successful"
Write-Output "Admin dashboard: successful"

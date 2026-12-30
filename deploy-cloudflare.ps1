# 韦斯莱家庭魔法时钟 - Cloudflare Workers + D1 一键上线脚本（Windows PowerShell）
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== 1/5 检查 Cloudflare 登录状态 ===" -ForegroundColor Yellow
$whoami = npx.cmd wrangler whoami 2>&1 | Out-String
if ($whoami -match "not authenticated") {
    Write-Host "尚未登录 Cloudflare，正在打开浏览器授权..." -ForegroundColor Cyan
    npx.cmd wrangler login
    if ($LASTEXITCODE -ne 0) { throw "Cloudflare 登录失败" }
} else {
    Write-Host "已登录 Cloudflare。" -ForegroundColor Green
}

Write-Host "=== 2/5 检查或创建 D1 数据库 weasley-clock-db ===" -ForegroundColor Yellow
$toml = Get-Content "wrangler.toml" -Raw -Encoding UTF8
if ($toml -match 'database_id\s*=\s*"00000000-0000-0000-0000-000000000000"') {
    Write-Host "检测到占位 database_id，正在创建远端 D1 数据库..." -ForegroundColor Cyan
    $out = npx.cmd wrangler d1 create weasley-clock-db 2>&1 | Out-String
    Write-Host $out
    if ($out -match '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})') {
        $dbId = $Matches[1]
        $toml = $toml -replace '00000000-0000-0000-0000-000000000000', $dbId
        Set-Content "wrangler.toml" $toml -Encoding UTF8 -NoNewline
        Write-Host "已自动写入 database_id = $dbId 到 wrangler.toml" -ForegroundColor Green
    } else {
        throw "未能从输出中解析 database_id，请手动将其填入 wrangler.toml"
    }
} else {
    Write-Host "wrangler.toml 已配置真实 database_id，跳过创建。" -ForegroundColor Green
}

Write-Host "=== 3/5 执行远端 D1 数据库迁移 ===" -ForegroundColor Yellow
npm.cmd run db:migrate:remote
if ($LASTEXITCODE -ne 0) { throw "远端数据库迁移失败" }

Write-Host "=== 4/5 配置管理员强密钥 ADMIN_SECRET ===" -ForegroundColor Yellow
$setSecret = Read-Host "是否现在设置/更新管理员密钥 ADMIN_SECRET？(Y/n)"
if ($setSecret -ne "n" -and $setSecret -ne "N") {
    npx.cmd wrangler secret put ADMIN_SECRET
}

Write-Host "=== 5/5 构建 Web 管理台并部署 Worker ===" -ForegroundColor Yellow
npm.cmd run deploy
if ($LASTEXITCODE -ne 0) { throw "部署失败" }

Write-Host "`n✅ 部署完成！请在浏览器打开上方 Workers 地址进行「首次初始化」；如需国内稳定直连，请在 Cloudflare 控制台为该 Worker 绑定自定义域名。" -ForegroundColor Green

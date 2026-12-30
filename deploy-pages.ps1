# 韦斯莱家庭魔法时钟 - Cloudflare Pages (*.pages.dev 免代理直连) 一键自建部署脚本
param(
    [string]$ProjectName = "weasley-clock-app"
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== 1/5 检查 Cloudflare 登录状态 ===" -ForegroundColor Yellow
$whoami = cmd /c "npx wrangler whoami" 2>&1 | Out-String
if ($whoami -match "not authenticated") {
    Write-Host "尚未登录 Cloudflare，正在打开浏览器授权..." -ForegroundColor Cyan
    cmd /c "npx wrangler login"
    if ($LASTEXITCODE -ne 0) { throw "Cloudflare 登录失败" }
} else {
    Write-Host "已登录 Cloudflare。" -ForegroundColor Green
}

Write-Host "=== 2/5 检查/更新 pages/wrangler.toml 项目名与 D1 绑定 ===" -ForegroundColor Yellow
$rootToml = Get-Content "wrangler.toml" -Raw -Encoding UTF8
$dbIdMatch = [regex]::Match($rootToml, 'database_id\s*=\s*"([0-9a-f\-]{36})"')
if (-not $dbIdMatch.Success -or $dbIdMatch.Groups[1].Value -eq "00000000-0000-0000-0000-000000000000") {
    Write-Host "未检测到真实 database_id，正在创建远端 D1 数据库 weasley-clock-db..." -ForegroundColor Cyan
    $out = cmd /c "npx wrangler d1 create weasley-clock-db" 2>&1 | Out-String
    Write-Host $out
    if ($out -match '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})') {
        $dbId = $Matches[1]
        $rootToml = $rootToml -replace '00000000-0000-0000-0000-000000000000', $dbId
        Set-Content "wrangler.toml" $rootToml -Encoding UTF8 -NoNewline
    } else {
        throw "未能从输出中解析 database_id"
    }
} else {
    $dbId = $dbIdMatch.Groups[1].Value
}

$pagesToml = @"
name = "$ProjectName"
compatibility_date = "2026-01-01"
pages_build_output_dir = "../web/dist"

[[d1_databases]]
binding = "DB"
database_name = "weasley-clock-db"
database_id = "$dbId"
"@
Set-Content "pages\wrangler.toml" $pagesToml -Encoding UTF8 -NoNewline
Write-Host "已写入 pages/wrangler.toml (project=$ProjectName, db=$dbId)" -ForegroundColor Green

Write-Host "=== 3/5 执行远端 D1 数据库迁移 (含多家庭 0003) ===" -ForegroundColor Yellow
cmd /c "npx wrangler d1 migrations apply weasley-clock-db --remote"
if ($LASTEXITCODE -ne 0) { throw "远端数据库迁移失败" }

Write-Host "=== 4/5 检查/创建 Cloudflare Pages 项目 ===" -ForegroundColor Yellow
$projList = cmd /c "npx wrangler pages project list" 2>&1 | Out-String
if ($projList -notmatch [regex]::Escape($ProjectName)) {
    cmd /c "cd pages && npx wrangler pages project create $ProjectName --production-branch main --force"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "创建项目失败（可能项目名已被占用），请通过 -ProjectName 指定新名称重试。" -ForegroundColor Red
        throw "Pages 项目创建失败"
    }
} else {
    Write-Host "Pages 项目 $ProjectName 已存在。" -ForegroundColor Green
}

Write-Host "=== 5/5 构建 Web 管理台并部署至 Cloudflare Pages ===" -ForegroundColor Yellow
npm.cmd run deploy:pages
if ($LASTEXITCODE -ne 0) { throw "Pages 部署失败" }

Write-Host "`n✅ 部署完成！国内免代理访问地址：https://$ProjectName.pages.dev" -ForegroundColor Green
Write-Host "提示：新用户打开 App 或网页直接点击「创建家庭」即可独立建家；老家庭默认家庭号为 family1。" -ForegroundColor Cyan
Write-Host "如需限制建家权限，可在 Cloudflare Pages 控制台为项目添加环境变量 Secret：REGISTER_CODE。" -ForegroundColor Gray

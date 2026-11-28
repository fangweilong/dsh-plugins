<#
.SYNOPSIS
    一键安装 DSH 插件：市场插件 dshmarket、本仓库 packages/ 下的全部 bundle、以及 plugins.txt 里列出的插件。

.DESCRIPTION
    每一项都走 `dsh plugin --profile <profile> add <spec>`——也就是插件管理器自己用的那条路径：
    pnpm 把包装进 profile，DSH 随后把声明了 dsh.bundle.patch 的包并进 dsh.profile.bundles。
    脚本不手改 profile 的 package.json 或 cordis.patch.yml，重复运行是安全的（已装的默认跳过）。

.PARAMETER Profile
    目标 profile，默认 desktop。用 dsh web / tui 的人可以传 web 或 tui。

.PARAMETER List
    额外插件清单，默认脚本目录下的 plugins.txt。传空字符串表示不读清单。

.PARAMETER DryRun
    只打印将要执行的命令，不改任何东西。

.PARAMETER Force
    已安装的也重新 add（升级到最新版、重新链接本地目录）。

.PARAMETER SkipMarket
    不装市场插件。

.PARAMETER SkipRepo
    不装本仓库 packages/ 下的 bundle。

.PARAMETER Dsh
    dsh 可执行文件路径。默认先找 PATH 上的 dsh，再找桌面端内置的启动器。

.EXAMPLE
    .\install-plugins.ps1 -DryRun

.EXAMPLE
    .\install-plugins.ps1 -Force

.NOTES
    host 半边不会热重载：装完要重启 DeepSeek Harness。
#>

#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Profile = 'desktop',
    [string]$List = (Join-Path $PSScriptRoot 'plugins.txt'),
    [switch]$DryRun,
    [switch]$Force,
    [switch]$SkipMarket,
    [switch]$SkipRepo,
    [string]$Dsh
)

# ---------------------------------------------------------------- 可改配置
# 市场插件。可以钉版本，例如 'dshmarket@1.85.0'。
$MarketPlugins = @(
    'dshmarket'
)

# 是否安装本仓库 packages/ 下的所有 bundle（自动发现，不写死名字）。
$InstallRepoBundles = $true

# 额外插件。不想改代码就写 plugins.txt，两边会合并。
$ExtraPlugins = @(
    # 'dsh-notify-me',
    # 'dsh-config-manager@0.12.0',
    # 'github:owner/repo',
)
# --------------------------------------------------------------------------

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }
$OutputEncoding = [Console]::OutputEncoding

$script:LogLines = New-Object System.Collections.ArrayList
$script:Installed = New-Object System.Collections.ArrayList
$script:ManifestPath = $null

function Write-Log {
    param([string]$Text, [ConsoleColor]$Color = [ConsoleColor]::Gray)
    Write-Host $Text -ForegroundColor $Color
    [void]$script:LogLines.Add($Text)
}

function Save-Log {
    $scratch = Join-Path $PSScriptRoot '.scratch'
    if (-not (Test-Path -LiteralPath $scratch)) {
        New-Item -ItemType Directory -Path $scratch -Force | Out-Null
    }
    $path = Join-Path $scratch ("install-plugins-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Set-Content -LiteralPath $path -Value ($script:LogLines -join "`r`n") -Encoding UTF8
    return $path
}

function Get-Prop {
    param($Object, [string]$Name)
    if ($null -eq $Object) { return $null }
    $prop = $Object.PSObject.Properties[$Name]
    if ($null -eq $prop) { return $null }
    return $prop.Value
}

function Get-JsonFile {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    try { return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json) }
    catch { return $null }
}

function Get-ObjectKeys {
    param($Object)
    if ($null -eq $Object) { return @() }
    return @($Object.PSObject.Properties | ForEach-Object { $_.Name })
}

function Resolve-Dsh {
    param([string]$Explicit)
    if ($Explicit) {
        if (-not (Test-Path -LiteralPath $Explicit)) { throw "指定的 dsh 不存在：$Explicit" }
        return (Resolve-Path -LiteralPath $Explicit).Path
    }
    $cmd = Get-Command dsh -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }

    $candidates = @()
    if ($env:OS -eq 'Windows_NT') {
        $candidates += 'C:\apps\dsh\resources\runtime\cli\bin\dsh.cmd'
        if ($env:LOCALAPPDATA) {
            $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd')
        }
        if ($env:ProgramFiles) {
            $candidates += (Join-Path $env:ProgramFiles 'DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd')
        }
    }
    else {
        $candidates += '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
    }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    throw "找不到 dsh。把 DeepSeek Harness 的 dsh 加进 PATH，或用 -Dsh <路径> 指定。"
}

function Get-DshHome {
    if ($env:DSH_HOME) { return $env:DSH_HOME }
    return (Join-Path $HOME '.dsh')
}

function Get-PackageNameFromSpec {
    param([string]$Spec)
    if ([string]::IsNullOrWhiteSpace($Spec)) { return $null }
    $s = $Spec.Trim()

    # 本地目录 / tgz：目录里读 package.json 的 name
    $pathLike = $s -replace '^(file|link):', ''
    if ($pathLike -ne $s -or [System.IO.Path]::IsPathRooted($pathLike)) {
        if ($pathLike -match '\.(tgz|tar\.gz)$') { return $null }
        $manifest = Get-JsonFile (Join-Path $pathLike 'package.json')
        return (Get-Prop $manifest 'name')
    }

    # git / 网址安装：名字要装完才知道
    if ($s -match '^(github|gitlab|bitbucket|gist):' -or
        $s -match '^git(\+[a-z]+)?://' -or
        $s -match '^git@' -or
        $s -match '^https?://') { return $null }

    # name@version，scope 开头的 @ 不算分隔符
    $at = $s.IndexOf('@', 1)
    if ($at -gt 0) { return $s.Substring(0, $at) }
    return $s
}

function New-Entry {
    param([string]$Kind, [string]$Spec, [string]$Label)
    return [pscustomobject]@{
        Kind  = $Kind
        Spec  = $Spec
        Label = $Label
        Name  = (Get-PackageNameFromSpec $Spec)
    }
}

function Get-RepoBundleEntries {
    $pkgs = Join-Path $PSScriptRoot 'packages'
    if (-not (Test-Path -LiteralPath $pkgs)) { return @() }
    $entries = @()
    foreach ($dir in (Get-ChildItem -LiteralPath $pkgs -Directory | Sort-Object Name)) {
        $manifest = Get-JsonFile (Join-Path $dir.FullName 'package.json')
        if ($null -eq $manifest) {
            Write-Log ("  ! 跳过 {0}：没有可读的 package.json" -f $dir.Name) -Color Yellow
            continue
        }
        $patch = Get-Prop (Get-Prop (Get-Prop $manifest 'dsh') 'bundle') 'patch'
        if ($null -eq $patch) {
            Write-Log ("  ! 跳过 {0}：不是 bundle（缺 dsh.bundle.patch）" -f $dir.Name) -Color Yellow
            continue
        }
        $entries += (New-Entry -Kind 'repo' -Spec $dir.FullName -Label (Get-Prop $manifest 'name'))
    }
    return $entries
}

function Get-ListEntries {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path) -or -not (Test-Path -LiteralPath $Path)) { return @() }
    $entries = @()
    foreach ($raw in (Get-Content -LiteralPath $Path -Encoding UTF8)) {
        $line = $raw.Trim()
        if ($line -eq '' -or $line.StartsWith('#')) { continue }
        $entries += (New-Entry -Kind 'extra' -Spec $line -Label $line)
    }
    return $entries
}

function Test-IsInstalled {
    param([string]$Name)
    if (-not $Name) { return $false }
    return ($script:Installed -contains $Name)
}

function Update-InstalledCache {
    $manifest = Get-JsonFile $script:ManifestPath
    $script:Installed = @(Get-ObjectKeys (Get-Prop $manifest 'dependencies'))
}

function Get-BundleList {
    $manifest = Get-JsonFile $script:ManifestPath
    return @(Get-Prop (Get-Prop (Get-Prop $manifest 'dsh') 'profile') 'bundles')
}

function Invoke-Entry {
    param($Entry)
    $result = [pscustomobject]@{
        Label  = $Entry.Label
        Spec   = $Entry.Spec
        Status = 'pending'
        Note   = ''
    }

    if ((Test-IsInstalled $Entry.Name) -and -not $Force) {
        Write-Log ("  [skip] {0}" -f $Entry.Label) -Color DarkGray
        $result.Status = 'skipped'
        $result.Note = '已安装'
        return $result
    }

    $depsBefore = @($script:Installed)
    $cliArgs = @('plugin', '--profile', $Profile, 'add', $Entry.Spec)
    $cmdLine = 'dsh ' + ($cliArgs -join ' ')

    if ($DryRun) {
        Write-Log ("  [dry]  {0}" -f $cmdLine) -Color DarkCyan
        $result.Status = 'dry-run'
        return $result
    }

    Write-Log ("  [add]  {0}" -f $Entry.Label) -Color Cyan
    Write-Log ("         {0}" -f $cmdLine) -Color DarkCyan

    # cwd 落在 profile 目录：pnpm 的 store 回退目录、临时文件都不会掉进仓库
    Push-Location -LiteralPath $script:ProfileDir
    try {
        & $DshPath @cliArgs 2>&1 | ForEach-Object { Write-Log ("         {0}" -f $_) -Color DarkGray }
        $code = $LASTEXITCODE
    }
    finally { Pop-Location }

    Update-InstalledCache
    $name = $Entry.Name
    if (-not $name) {
        # git / 网址安装：用依赖表的差集认出它落到了哪个名字
        $added = @($script:Installed | Where-Object { $depsBefore -notcontains $_ })
        if ($added.Count -eq 1) { $name = $added[0] }
    }

    if ($code -ne 0) {
        $result.Status = 'failed'
        $result.Note = "exit=$code"
        Write-Log ('         -> 失败（exit={0}），详见上面的输出' -f $code) -Color Red
        return $result
    }

    if (-not $name) {
        $result.Status = 'installed'
        $result.Note = '已装（名字未知，无法核对激活状态）'
        return $result
    }
    if (-not (Test-IsInstalled $name)) {
        $result.Status = 'failed'
        $result.Note = "package.json 里没有 $name"
        Write-Log ("         -> pnpm 说成功，但 profile 里找不到 {0}" -f $name) -Color Red
        return $result
    }

    $bundleDir = Join-Path (Join-Path (Get-DshHome) (Join-Path 'profiles' $Profile)) ('node_modules/' + $name)
    $installedManifest = Get-JsonFile (Join-Path $bundleDir 'package.json')
    $declaresPatch = $null -ne (Get-Prop (Get-Prop (Get-Prop $installedManifest 'dsh') 'bundle') 'patch')
    if ($declaresPatch -and -not ((Get-BundleList) -contains $name)) {
        $result.Status = 'installed'
        $result.Note = '已装但没进 dsh.profile.bundles'
        Write-Log ('         -> 已安装，但没有被并入 dsh.profile.bundles，重启后可能不加载') -Color Yellow
        return $result
    }

    $result.Status = 'installed'
    if ($declaresPatch) { $result.Note = '已激活' }
    return $result
}

# ------------------------------------------------------------------ 主流程
$global:DshPath = $null

Write-Log '' 
Write-Log 'DSH 插件一键安装' -Color White
Write-Log ('  仓库：{0}' -f $PSScriptRoot)
Write-Log ('  profile：{0}' -f $Profile)

$DshPath = Resolve-Dsh $Dsh
Write-Log ('  dsh：{0}' -f $DshPath)

$profileDir = Join-Path (Join-Path (Get-DshHome) 'profiles') $Profile
$script:ProfileDir = $profileDir
$script:ManifestPath = Join-Path $profileDir 'package.json'
if (-not (Test-Path -LiteralPath $script:ManifestPath)) {
    throw "profile '$Profile' 还没初始化。先打开一次 DeepSeek Harness 桌面端（或跑一次 dsh $Profile），再执行这个脚本。"
}

Update-InstalledCache
Write-Log ('  已装：{0} 个依赖' -f $script:Installed.Count)
if ($DryRun) { Write-Log '  模式：dry-run（不改任何文件）' -Color DarkCyan }

$queue = @()
if (-not $SkipMarket) {
    foreach ($spec in $MarketPlugins) {
        if ([string]::IsNullOrWhiteSpace($spec)) { continue }
        $queue += (New-Entry -Kind 'market' -Spec $spec.Trim() -Label $spec.Trim())
    }
}
if ($InstallRepoBundles -and -not $SkipRepo) {
    Write-Log ''
    Write-Log '本仓库的 bundle：' -Color White
    $repoEntries = @(Get-RepoBundleEntries)
    if ($repoEntries.Count -eq 0) { Write-Log '  （packages/ 下没有可装的 bundle）' -Color DarkGray }
    foreach ($entry in $repoEntries) { Write-Log ('  - {0}' -f $entry.Label) -Color DarkGray }
    $queue += $repoEntries
}
$listEntries = @(Get-ListEntries $List)
if ($listEntries.Count -gt 0) {
    Write-Log ''
    Write-Log ('清单里的插件（{0}）：' -f $List) -Color White
    foreach ($entry in $listEntries) { Write-Log ('  - {0}' -f $entry.Label) -Color DarkGray }
}
$queue += $listEntries

# 去重：同一 spec 只装一次
$seen = @{}
$unique = @()
foreach ($entry in $queue) {
    $key = $entry.Spec.Trim().ToLowerInvariant()
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = $true
    $unique += $entry
}

if ($unique.Count -eq 0) {
    Write-Log ''
    Write-Log '没有要装的东西：清单是空的。' -Color Yellow
}

$results = @()
$failed = 0
$index = 0
foreach ($entry in $unique) {
    $index++
    Write-Log ''
    Write-Log ('[{0}/{1}] {2}' -f $index, $unique.Count, $entry.Label) -Color White
    $result = Invoke-Entry $entry
    if ($result.Status -eq 'failed') { $failed++ }
    $results += $result
}

# ------------------------------------------------------------------ 汇总
Write-Log ''
Write-Log '汇总' -Color White
foreach ($result in $results) {
    $mark = switch ($result.Status) {
        'installed' { '[ok]  ' }
        'skipped'   { '[skip]' }
        'dry-run'   { '[dry] ' }
        default     { '[fail]' }
    }
    $color = switch ($result.Status) {
        'installed' { [ConsoleColor]::Green }
        'skipped'   { [ConsoleColor]::DarkGray }
        'dry-run'   { [ConsoleColor]::DarkCyan }
        default     { [ConsoleColor]::Red }
    }
    $suffix = if ($result.Note) { '  — ' + $result.Note } else { '' }
    Write-Log ('  {0} {1}{2}' -f $mark, $result.Label, $suffix) -Color $color
}

if ($unique.Count -gt 0 -and -not $DryRun -and $failed -eq 0) {
    Write-Log ''
    Write-Log '重启 DeepSeek Harness 后生效（host 半边不热重载）。设置 → 插件 里能逐行核对。' -Color Cyan
}
if ($failed -gt 0) {
    Write-Log ''
    Write-Log ('{0} 项失败。按上面的输出处理后重跑即可，已装好的会被跳过。' -f $failed) -Color Yellow
}

$logPath = Save-Log
Write-Log ('日志：{0}' -f $logPath) -Color DarkGray

if ($failed -gt 0) { exit 1 }
exit 0

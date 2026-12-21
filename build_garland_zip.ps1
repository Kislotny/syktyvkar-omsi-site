$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root      = $PWD
$zipPath   = Join-Path $root '1_VOLGABUS_5270h_autoclutch.zip'
$stage     = Join-Path $root '_build_stage'
$meshSrc   = Join-Path $root 'omsi_mod\_src\Garland.o3d'
$outZip    = Join-Path $root '1_VOLGABUS_5270h_autoclutch_garland.zip'

if(Test-Path $stage){ Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null

# 1) extract full mod
Write-Output "Extracting source zip..."
[System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath,$stage)

$modelDir  = Join-Path $stage 'Vehicles\1_VOLGABUS_5270h\Model'
$salonDir  = Join-Path $modelDir '5270\Salon'
$cfgPath   = Join-Path $modelDir 'model_5270h.cfg'
if(-not (Test-Path $cfgPath)){ throw "model_5270h.cfg not found at $cfgPath" }
if(-not (Test-Path $salonDir)){ throw "salon dir not found at $salonDir" }

# 2) drop mesh in
Copy-Item $meshSrc (Join-Path $salonDir 'Garland.o3d') -Force
Write-Output "Copied Garland.o3d -> $salonDir"

# 3) patch config: insert new [mesh] block right after the Svet_Sal [matl_nightmap] block
$cfg = [IO.File]::ReadAllText($cfgPath)
$nl  = if($cfg.Contains("`r`n")){ "`r`n" } else { "`n" }

# locate the Svet_Sal mesh block, then its [matl_nightmap] light_on.png, insert after that
$lines = $cfg -split "`r`n|`n", 0
# rebuild with explicit newline handling
$nl  = if($cfg.Contains("`r`n")){ "`r`n" } else { "`n" }
$lines = [regex]::Split($cfg, "\r\n|\n")

$svetIdx = -1
for($i=0;$i -lt $lines.Length;$i++){
  if($lines[$i].Trim() -eq '5270\Salon\Svet_Sal.o3d'){ $svetIdx=$i; break }
}
if($svetIdx -lt 0){ throw "Svet_Sal.o3d line not found in cfg" }

# find next [matl_nightmap] + light_on.png after svetIdx
$nightIdx = -1
for($i=$svetIdx;$i -lt ($lines.Length-1);$i++){
  if($lines[$i].Trim() -eq '[matl_nightmap]' -and $lines[$i+1].Trim() -eq 'light_on.png'){ $nightIdx=$i+1; break }
}
if($nightIdx -lt 0){ throw "Svet_Sal [matl_nightmap] light_on.png not found" }

$insertAt = $nightIdx + 1
$blockLines = @(
  '',
  '[mesh]',
  '5270\Salon\Garland.o3d',
  '',
  '[matl]',
  'light_off.png',
  '0',
  '',
  '[matl_change]',
  'light_off.png',
  '0',
  'light_kn_svet_sal',
  '',
  '[matl_item]',
  '',
  '[matl_nightmap]',
  'light_on.png'
)
$newLines = New-Object System.Collections.ArrayList
for($i=0;$i -lt $insertAt;$i++){ [void]$newLines.Add($lines[$i]) }
foreach($bl in $blockLines){ [void]$newLines.Add($bl) }
for($i=$insertAt;$i -lt $lines.Length;$i++){ [void]$newLines.Add($lines[$i]) }

$cfg2 = ($newLines -join $nl)
[IO.File]::WriteAllText($cfgPath,$cfg2,(New-Object Text.UTF8Encoding($false)))
Write-Output "Patched model_5270h.cfg (inserted Garland mesh block after Svet_Sal nightmap, line $($insertAt+1))"

# 4) sanity-check the result
$verify = [IO.File]::ReadAllText($cfgPath)
$cnt = ([regex]::Matches($verify,'5270\\Salon\\Garland\.o3d')).Count
Write-Output "Garland references in cfg: $cnt (expect 1)"
if($cnt -ne 1){ throw "expected exactly 1 Garland reference" }

# 5) rezip
if(Test-Path $outZip){ Remove-Item $outZip -Force }
Write-Output "Packing $outZip ..."
[System.IO.Compression.ZipFile]::CreateFromDirectory($stage,$outZip,[System.IO.Compression.CompressionLevel]::Optimal,$false)
$sz=(Get-Item $outZip).Length
Write-Output ("DONE {0}  bytes={1:N0}  ({2:N1} MB)" -f $outZip,$sz,($sz/1MB))

# 6) quick post-check: open the produced zip and confirm entries
$z=[System.IO.Compression.ZipFile]::OpenRead($outZip)
$g=$z.Entries | Where-Object { $_.FullName -like '*Garland.o3d' }
$c=$z.Entries | Where-Object { $_.FullName -like '*model_5270h.cfg' }
Write-Output ("zip entries={0}  garlandEntry={1}  cfgEntry={2}" -f $z.Entries.Count,$g.FullName,$c.FullName)
$z.Dispose()
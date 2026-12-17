<#
.SYNOPSIS
  Creates the 3 SharePoint Groups, 5 SharePoint Lists (with exact internal column names),
  and imports exported CSV data from .\export_data\ into Najran University SharePoint.

.EXAMPLE
  # 1. Install PnP.PowerShell once (PowerShell 7 recommended):
  Install-Module PnP.PowerShell -Scope CurrentUser

  # 2. Run this script:
  .\scripts\setup-and-import-sharepoint.ps1 -SiteUrl "https://nu.sharepoint.com/sites/Dormitory"
#>

param(
  [Parameter(Mandatory = $true)]
  [string]$SiteUrl,

  [string]$ExportDir = ".\export_data",

  [switch]$SkipImport
)

$ErrorActionPreference = "Stop"

Write-Host "🔗 جاري الاتصال بموقع SharePoint: $SiteUrl ..." -ForegroundColor Cyan
Connect-PnPOnline -Url $SiteUrl -Interactive

# =====================================================================
# 1. Create SharePoint Groups
# =====================================================================
$groups = @("Dorm_Admins", "Dorm_Supervisors", "Dorm_Guards")
foreach ($g in $groups) {
  $existing = Get-PnPGroup -Identity $g -ErrorAction SilentlyContinue
  if (-not $existing) {
    New-PnPGroup -Title $g | Out-Null
    Write-Host "✅ تم إنشاء المجموعة: $g" -ForegroundColor Green
  } else {
    Write-Host "ℹ️ المجموعة موجودة مسبقاً: $g" -ForegroundColor Yellow
  }
}

# Helper to ensure list + fields
function Ensure-List($title) {
  $list = Get-PnPList -Identity $title -ErrorAction SilentlyContinue
  if (-not $list) {
    $list = New-PnPList -Title $title -Template GenericList
    Write-Host "✅ تم إنشاء القائمة: $title" -ForegroundColor Green
  } else {
    Write-Host "ℹ️ القائمة موجودة مسبقاً: $title" -ForegroundColor Yellow
  }
  return $list
}

function Ensure-Field($listTitle, $internalName, $displayName, $type, $choices = $null) {
  $f = Get-PnPField -List $listTitle -Identity $internalName -ErrorAction SilentlyContinue
  if (-not $f) {
    if ($type -eq "Choice" -and $choices) {
      Add-PnPField -List $listTitle -DisplayName $displayName -InternalName $internalName -Type Choice -Choices $choices -AddToDefaultView | Out-Null
    } else {
      Add-PnPField -List $listTitle -DisplayName $displayName -InternalName $internalName -Type $type -AddToDefaultView | Out-Null
    }
    Write-Host "   + عمود: $internalName ($type)" -ForegroundColor Gray
  }
}

# =====================================================================
# 2. Create the 5 SharePoint Lists & Exact Columns
# =====================================================================

# List 1: Students
Ensure-List "Students" | Out-Null
Ensure-Field "Students" "StudentID" "StudentID" "Text"
Ensure-Field "Students" "StudentEmail" "StudentEmail" "Text"
Ensure-Field "Students" "Building" "Building" "Text"
Ensure-Field "Students" "RoomNumber" "RoomNumber" "Text"
Ensure-Field "Students" "Status" "Status" "Choice" @("داخل السكن", "خارج السكن")

# List 2: ExitLogs
Ensure-List "ExitLogs" | Out-Null
Ensure-Field "ExitLogs" "StudentID" "StudentID" "Text"
Ensure-Field "ExitLogs" "StudentName" "StudentName" "Text"
Ensure-Field "ExitLogs" "ActionType" "ActionType" "Choice" @("خروج", "عودة")
Ensure-Field "ExitLogs" "ActionTime" "ActionTime" "DateTime"
Ensure-Field "ExitLogs" "GuardEmail" "GuardEmail" "Text"

# List 3: Shifts
Ensure-List "Shifts" | Out-Null
Ensure-Field "Shifts" "SupervisorEmail" "SupervisorEmail" "Text"
Ensure-Field "Shifts" "ShiftDay" "ShiftDay" "Text"
Ensure-Field "Shifts" "StartTime" "StartTime" "Text"
Ensure-Field "Shifts" "EndTime" "EndTime" "Text"

# List 4: SupervisorAttendance
Ensure-List "SupervisorAttendance" | Out-Null
Ensure-Field "SupervisorAttendance" "SupervisorEmail" "SupervisorEmail" "Text"
Ensure-Field "SupervisorAttendance" "CheckInTime" "CheckInTime" "DateTime"
Ensure-Field "SupervisorAttendance" "Latitude" "Latitude" "Number"
Ensure-Field "SupervisorAttendance" "Longitude" "Longitude" "Number"
Ensure-Field "SupervisorAttendance" "IsVerified" "IsVerified" "Boolean"

# List 5: MaintenanceRequests (Attachments enabled)
Ensure-List "MaintenanceRequests" | Out-Null
Set-PnPList -Identity "MaintenanceRequests" -EnableAttachments $true | Out-Null
Ensure-Field "MaintenanceRequests" "StudentEmail" "StudentEmail" "Text"
Ensure-Field "MaintenanceRequests" "StudentName" "StudentName" "Text"
Ensure-Field "MaintenanceRequests" "BuildingAndRoom" "BuildingAndRoom" "Text"
Ensure-Field "MaintenanceRequests" "Description" "Description" "Note"
Ensure-Field "MaintenanceRequests" "Status" "Status" "Choice" @("جديد", "قيد المعالجة", "مكتمل")
Ensure-Field "MaintenanceRequests" "CreatedDate" "CreatedDate" "DateTime"

if ($SkipImport) {
  Write-Host "`n🎉 تم إنشاء القوائم والمجموعات بنجاح (تم تخطي الاستيراد)." -ForegroundColor Green
  exit 0
}

# =====================================================================
# 3. Import Exported CSV Data into SharePoint Lists
# =====================================================================

# Import Students.csv (with duplicate check by StudentID)
$studentsCsv = Join-Path $ExportDir "Students.csv"
if (Test-Path $studentsCsv) {
  $rows = Import-Csv -Path $studentsCsv -Encoding UTF8
  $existingIds = @{}
  Get-PnPListItem -List "Students" -PageSize 1000 | ForEach-Object {
    $sid = $_["StudentID"]
    if ($sid) { $existingIds[$sid] = $true }
  }
  $added = 0
  foreach ($r in $rows) {
    if ($r.StudentID -and $existingIds.ContainsKey($r.StudentID)) { continue }
    Add-PnPListItem -List "Students" -Values @{
      Title        = $r.Title
      StudentID    = $r.StudentID
      StudentEmail = $r.StudentEmail
      Building     = $r.Building
      RoomNumber   = $r.RoomNumber
      Status       = if ($r.Status) { $r.Status } else { "داخل السكن" }
    } | Out-Null
    $added++
  }
  Write-Host "📥 تم رفع $added طالب جديد إلى قائمة Students." -ForegroundColor Green
}

# Import ExitLogs.csv
$logsCsv = Join-Path $ExportDir "ExitLogs.csv"
if (Test-Path $logsCsv) {
  $rows = Import-Csv -Path $logsCsv -Encoding UTF8
  $count = 0
  foreach ($r in $rows) {
    Add-PnPListItem -List "ExitLogs" -Values @{
      Title       = $r.Title
      StudentID   = $r.StudentID
      StudentName = $r.StudentName
      ActionType  = if ($r.ActionType) { $r.ActionType } else { "عودة" }
      ActionTime  = $r.ActionTime
      GuardEmail  = $r.GuardEmail
    } | Out-Null
    $count++
  }
  Write-Host "📥 تم رفع $count سجل إلى قائمة ExitLogs." -ForegroundColor Green
}

# Import MaintenanceRequests.csv
$maintCsv = Join-Path $ExportDir "MaintenanceRequests.csv"
if (Test-Path $maintCsv) {
  $rows = Import-Csv -Path $maintCsv -Encoding UTF8
  $count = 0
  foreach ($r in $rows) {
    Add-PnPListItem -List "MaintenanceRequests" -Values @{
      Title           = $r.Title
      StudentEmail    = $r.StudentEmail
      StudentName     = $r.StudentName
      BuildingAndRoom = $r.BuildingAndRoom
      Description     = $r.Description
      Status          = if ($r.Status) { $r.Status } else { "جديد" }
      CreatedDate     = $r.CreatedDate
    } | Out-Null
    $count++
  }
  Write-Host "📥 تم رفع $count بلاغ صيانة إلى قائمة MaintenanceRequests." -ForegroundColor Green
}

# Import Shifts.csv
$shiftsCsv = Join-Path $ExportDir "Shifts.csv"
if (Test-Path $shiftsCsv) {
  $rows = Import-Csv -Path $shiftsCsv -Encoding UTF8
  $count = 0
  foreach ($r in $rows) {
    Add-PnPListItem -List "Shifts" -Values @{
      Title           = $r.Title
      SupervisorEmail = $r.SupervisorEmail
      ShiftDay        = $r.ShiftDay
      StartTime       = $r.StartTime
      EndTime         = $r.EndTime
    } | Out-Null
    $count++
  }
  Write-Host "📥 تم رفع $count وردية إلى قائمة Shifts." -ForegroundColor Green
}

Write-Host "`n🎉 اكتمل تجهيز SharePoint واستيراد جميع البيانات من Railway بنجاح!" -ForegroundColor Cyan

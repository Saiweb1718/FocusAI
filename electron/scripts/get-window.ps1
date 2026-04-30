Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WinAPI {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@

$hwnd = [WinAPI]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 512
[void][WinAPI]::GetWindowText($hwnd, $sb, 512)
$title = $sb.ToString()

$pid2 = 0
[void][WinAPI]::GetWindowThreadProcessId($hwnd, [ref]$pid2)
$procObj = Get-Process -Id $pid2 -ErrorAction SilentlyContinue
$procName = $procObj.ProcessName
$procPath = $procObj.Path

# Output: title|processName|processPath
Write-Output "$title|$procName|$procPath"
